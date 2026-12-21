/*
 * Copyright 2024 Kyle Micallef Bonnici
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { relative } from 'path';
import {
	DiagnosticSeverity,
	DiagnosticTag,
	MarkupContent,
	MarkupKind,
	Position,
	Range,
} from 'vscode-languageserver';
import { DeleteProperty } from '../ast/dtc/deleteProperty';
import { DeleteNode } from '../ast/dtc/deleteNode';
import {
	genContextDiagnostic,
	addWords,
	compareWords,
	createTokenIndex,
	findMappedAddress,
	getDeepestAstNodeAfter,
	getDeepestAstNodeBefore,
	getDeepestAstNodeInBetween,
	positionInBetween,
	positionSameLineAndNotAfter,
	toRangeWithTokenIndex,
	fsPathToVirtualFsPath,
	toRange,
	escapeMarkdown,
} from '../helpers';
import {
	ContextIssues,
	FileDiagnostic,
	MacroRegistryItem,
	RangeMapping,
	NexusMapEntry,
	SearchableResult,
	RegMapping,
	TokenIndexes,
} from '../types';
import {
	DtcChildNode,
	DtcRefNode,
	DtcRootNode,
	NodeName,
} from '../ast/dtc/node';
import { LabelAssign } from '../ast/dtc/label';
import { ASTBase } from '../ast/base';
import { DeleteBase } from '../ast/dtc/delete';
import { LabelRef } from '../ast/dtc/labelRef';
import { NumberValue } from '../ast/dtc/values/number';
import { ArrayValues } from '../ast/dtc/values/arrayValue';
import { getNodeNamesOrNodeLabelRef } from '../ast/helpers';
import { getStandardType } from '../dtsTypes/standardTypes';
import { BindingLoader } from '../dtsTypes/bindings/bindingLoader';
import { INodeType, NodeType } from '../dtsTypes/types';
import {
	MemoryView,
	SerializedDeleteProperty,
	SerializedNexusMap,
	SerializedNode,
} from '../types/index';
import {
	flatNumberValues,
	getU32ValueFromProperty,
	resolvePhandleNode,
} from '../dtsTypes/standardTypes/helpers';
import { Expression } from '../ast/cPreprocessors/expression';
import { NodePathRef } from '../ast/dtc/values/nodePath';
import { Property } from './property';

type MappedReg = {
	startAddress: number[];
	startAddressRaw: number[];
	size: number[];
	endAddress: number[];
	endAddressRaw: number[];
	inMappingRange: boolean;
	mappingEnd?: number[];
	mappedAst?: { range: Range; fsPath: string };
	regRangeTokens: TokenIndexes;
	missingMapping: boolean;
	/** Position of the original pair in the node's `reg` property. */
	index?: number;
	mappedTo: Node;
};

/** Highest node sharing `node`'s child address space through empty `ranges;` properties. */
const addressSpaceOf = (node: Node): Node => {
	let space = node;
	while (
		space.parent &&
		space.getProperty('ranges') &&
		!space.getProperty('ranges')?.ast.values
	) {
		space = space.parent;
	}
	return space;
};

export interface Mapping {
	expressions: Expression[];
	node: Node;
	property: Property;
	specifierSpace: string;
}

export type InterruptMapping = Omit<Mapping, 'specifierSpace'> &
	Partial<Pick<Mapping, 'specifierSpace'>>;

export class Node {
	public implementations: (DtcChildNode | DtcRootNode | DtcRefNode)[] = [];
	private _properties: Property[] = [];
	private _deletedProperties: { property: Property; by: DeleteProperty }[] =
		[];
	private _deletedNodes: { node: Node; by: DeleteNode }[] = [];
	public deletes: DeleteBase[] = [];
	private _nodes: Node[] = [];
	linkedNodeNamePaths: NodeName[] = [];
	linkedRefLabels: LabelRef[] = [];
	interrupControlerMapping: InterruptMapping[] = [];
	spesifierNexusMapping: Mapping[] = [];

	private _nodeTypes: INodeType[] | undefined;

	get definitions(): (DtcChildNode | DtcRootNode)[] {
		return this.implementations.filter(
			(i) => i instanceof DtcChildNode || i instanceof DtcRootNode,
		);
	}

	static toJson(node: Node) {
		const obj: any = {};
		node.properties.forEach(
			(p) => (obj[p.name] = p.ast.values?.toJson() ?? true),
		);
		node.nodes.forEach((n) => (obj[n.fullName] = Node.toJson(n)));

		return obj;
	}

	constructor(
		public readonly bindingLoader: BindingLoader | undefined,
		public readonly name: string,
		public readonly address?: number[],
		public readonly parent: Node | null = null,
	) {
		parent?.addNode(this);
	}

	get disabled() {
		const statusProperty = this.getProperty('status');
		const value = statusProperty?.ast.quickValues;

		return value?.at(0) === 'disabled';
	}

	get nodeTypes(): INodeType[] {
		if (this._nodeTypes) {
			return this._nodeTypes;
		}

		if (!this.bindingLoader) {
			this._nodeTypes = [getStandardType(this)];
			return this._nodeTypes;
		}

		if (!this.getProperty('compatible')) {
			const childType = this.parent?.nodeType?.childNodeType?.(this);

			if (childType) {
				this._nodeTypes = [childType];
				return this._nodeTypes;
			}
		}

		this._nodeTypes = this.bindingLoader.getNodeTypes(this).type;
		return this._nodeTypes;
	}

	get nodeType(): INodeType | undefined {
		return this.nodeTypes.find(
			(t) =>
				!t.onBus ||
				this.parent?.nodeType?.bus?.some((b) => b === t.onBus),
		);
	}

	isChildOf(node: Node): boolean {
		if (!this.parent) {
			return false;
		}
		return this.parent === node ? true : this.parent.isChildOf(node);
	}

	public isReferenced(): boolean {
		return (
			this.implementations.some((i) => i instanceof DtcRefNode) ||
			this.linkedRefLabels.length > 0 ||
			this.linkedNodeNamePaths.length > 0
		);
	}

	public getReferenceBy(node: DtcRefNode): Node | undefined {
		const referancesImp = this.implementations.filter(
			(i) => i instanceof DtcRefNode,
		);
		if (referancesImp.some((n) => n === node)) {
			return this;
		}

		return [...this._nodes, ...this._deletedNodes.map((n) => n.node)]
			.map((n) => n.getReferenceBy(node))
			.find((n) => n);
	}

	get nodeNameOrLabelRef(): (NodeName | LabelRef)[] {
		return getNodeNamesOrNodeLabelRef(this.implementations);
	}

	getDeepestAstNode(
		file: string,
		position: Position,
	): Omit<SearchableResult, 'runtime'> | undefined {
		const inNode = this.implementations.find((i) =>
			positionInBetween(i, file, position),
		);

		if (inNode) {
			const inDeletes = this.deletes
				.map((p) => ({
					item: this,
					ast: getDeepestAstNodeInBetween(p, file, position),
					beforeAst: getDeepestAstNodeBefore(p, file, position),
					afterAst: getDeepestAstNodeAfter(p, file, position),
				}))
				.find((i) => positionInBetween(i.ast, file, position));

			if (inDeletes) {
				return inDeletes;
			}

			const inProperty = [
				...this._properties.flatMap((p) => [p, ...p.allReplaced]),
				...this._deletedProperties.flatMap((d) => [
					d.property,
					...d.property.allReplaced,
				]),
			]
				.map((p) => ({
					item: p,
					ast: p.ast,
				}))
				.find(
					(i) =>
						positionInBetween(i.ast, file, position) ||
						(i.ast.lastToken.value !== ';' &&
							positionSameLineAndNotAfter(i.ast, file, position)),
				);

			if (inProperty) {
				return inProperty.item.getDeepestAstNode(file, position);
			}

			const inChildNode = [
				...this._nodes,
				...this._deletedNodes.map((d) => d.node),
			]
				.map((n) => n.getDeepestAstNode(file, position))
				.find((i) => i);

			if (inChildNode) {
				return inChildNode;
			}

			const deepestAstNode = getDeepestAstNodeInBetween(
				inNode,
				file,
				position,
			);

			return {
				item: this,
				ast: deepestAstNode,
				beforeAst: getDeepestAstNodeBefore(
					deepestAstNode,
					file,
					position,
				),
				afterAst: getDeepestAstNodeAfter(
					deepestAstNode,
					file,
					position,
				),
			};
		}

		return;
	}

	get labels(): LabelAssign[] {
		return this.implementations.flatMap((i) =>
			i instanceof DtcRootNode ? [] : i.labels,
		);
	}

	get labelsMapped() {
		return this.labels.map((l) => ({
			label: l,
			owner: this,
		}));
	}

	get allBindingsProperties(): Property[] {
		return [
			...this.properties.filter((p) => p.name === 'compatible'),
			...this._nodes.flatMap((n) => n.allBindingsProperties),
		];
	}

	get allDescendantsLabels(): LabelAssign[] {
		return [
			...this.labels,
			...this._nodes.flatMap((n) => n.allDescendantsLabels),
		];
	}

	get allDescendantsLabelsMapped(): {
		label: LabelAssign;
		owner: Property | Node | null;
	}[] {
		return [
			...this.labelsMapped,
			...this.properties.flatMap((p) => p.labelsMapped),
			...this._nodes.flatMap((n) => n.allDescendantsLabelsMapped),
		];
	}

	getOverlappingNodeAddressesIssues(
		macros: Map<string, MacroRegistryItem>,
	): FileDiagnostic[] {
		return this._nodes
			.filter((n) => !n.disabled)
			.flatMap((node) => {
				const regs = node.regArray(macros);
				const otherNodes = this._nodes.filter(
					(n) => n !== node && !n.disabled,
				);

				return (
					regs?.flatMap((reg) => {
						const collidingNodes = otherNodes
							.flatMap((otherNode) =>
								otherNode
									.regArray(macros)
									?.filter(
										(r) =>
											compareWords(
												r.startAddress,
												reg.endAddress,
											) < 0 &&
											compareWords(
												reg.startAddress,
												r.endAddress,
											) < 0,
									)
									.flatMap((r) => ({
										reg: r,
										node: otherNode,
									})),
							)
							.filter((v) => !!v);

						if (collidingNodes.length) {
							return genContextDiagnostic(
								ContextIssues.ADDRESS_RANGE_COLLIDES,
								reg.rangeTokens.start,
								reg.rangeTokens.end,
								node.properties.find((p) => p.name === 'reg')
									?.ast ?? node.implementations[0],
								{
									severity: DiagnosticSeverity.Information,
									linkedTo: collidingNodes.map((n) => ({
										range: toRangeWithTokenIndex(
											n.reg.rangeTokens.start,
											n.reg.rangeTokens.end,
										),
										fsPath: n.reg.rangeTokens.start.fsPath,
									})),
									templateStrings: [
										node.fullName,
										`0x${reg.startAddress
											.map((c, i) =>
												c
													.toString(16)
													.padStart(i ? 8 : 0, '0'),
											)
											.join('')}`,
										`0x${reg.endAddress
											.map((c, i) =>
												c
													.toString(16)
													.padStart(i ? 8 : 0, '0'),
											)
											.join('')}`,
									],
									linkedToTemplateStrings: collidingNodes.map(
										(n) => [
											n.node.fullName,
											`0x${n.reg.startAddress
												.map((c, i) =>
													c
														.toString(16)
														.padStart(
															i ? 8 : 0,
															'0',
														),
												)
												.join('')}`,
											`0x${n.reg.endAddress
												.map((c, i) =>
													c
														.toString(16)
														.padStart(
															i ? 8 : 0,
															'0',
														),
												)
												.join('')}`,
										],
									),
								},
							);
						}

						return [];
					}) ?? []
				);
			});
	}

	private missingBinding: FileDiagnostic[] = [];
	getIssues(macros: Map<string, MacroRegistryItem>): FileDiagnostic[] {
		const issues = [
			...this.properties.flatMap((p) => p.issues),
			...this._nodes.flatMap((n) => n.getIssues(macros)),
			...this._deletedNodes.flatMap((n) => n.node.getIssues(macros)),
			...this.deletedPropertiesIssues,
			...this.deletedNodesIssues,
			...this.missingBinding,
			...this.getOverlappingNodeAddressesIssues(macros),
		];
		if (this.name === '/' && this.implementations.length) {
			if (!this._nodes.some((n) => n.name === 'cpus')) {
				const definition =
					this.implementations[this.implementations.length - 1];
				const item = definition.identifierAst ?? definition;
				issues.push(
					genContextDiagnostic(
						ContextIssues.MISSING_NODE,
						item.firstToken,
						item.lastToken,
						item,
						{
							severity: DiagnosticSeverity.Error,
							linkedTo: this.implementations.slice(0, -1),
							templateStrings: ['/', 'cpus'],
						},
					),
				);
			}
			// TODO look into this as zephyr boards do not have this node in root all the time
			// if (!this._nodes.some((n) => n.name === "memory")) {
			//   issues.push(
			//     genIssue(
			//       ContextIssues.MISSING_NODE,
			//       this.definitions.at(-1)!,
			//       DiagnosticSeverity.Error,
			//       this.definitions.slice(0, -1),
			//       undefined,
			//       ["/", "memory"]
			//     )
			//   );
			// }
		}
		return issues;
	}

	get deletedPropertiesIssues(): FileDiagnostic[] {
		return [
			...this._deletedProperties.flatMap((meta) => [
				genContextDiagnostic(
					ContextIssues.DELETE_PROPERTY,
					meta.property.ast.firstToken,
					meta.property.ast.lastToken,
					meta.property.ast,
					{
						severity: DiagnosticSeverity.Hint,
						tags: [DiagnosticTag.Deprecated],
						linkedTo: [meta.by],
						templateStrings: [meta.property.name],
					},
				),
				...meta.property.allReplaced.map((p) =>
					genContextDiagnostic(
						ContextIssues.DELETE_PROPERTY,
						p.ast.firstToken,
						p.ast.lastToken,
						p.ast,
						{
							severity: DiagnosticSeverity.Hint,
							linkedTo: [meta.by],
							tags: [DiagnosticTag.Deprecated],
							templateStrings: [meta.property.name],
						},
					),
				),
				...meta.property.issues,
			]),
		];
	}

	get deletedNodesIssues(): FileDiagnostic[] {
		return this._deletedNodes.flatMap((meta) => [
			...meta.node.implementations
				.filter(
					(i) => i instanceof DtcChildNode || i instanceof DtcRefNode,
				)
				.flatMap((node) => {
					let name: string;
					if (node instanceof DtcChildNode) {
						name = node.name!.toString();
					} else if (node.reference instanceof LabelRef) {
						name = node.reference!.label!.value;
					} else {
						name = node.reference!.path!.pathParts.at(-1)!.name;
					}
					return genContextDiagnostic(
						ContextIssues.DELETE_NODE,
						node.firstToken,
						node.lastToken,
						node,
						{
							severity: DiagnosticSeverity.Hint,
							linkedTo: [meta.by],
							tags: [DiagnosticTag.Deprecated],
							templateStrings: [name],
						},
					);
				}),
		]);
	}

	get path(): string[] {
		return this.parent
			? [...this.parent.path, this.fullName]
			: [this.fullName];
	}

	get pathString(): string {
		return `/${this.path.slice(1).join('/')}`;
	}

	get defaultProperties(): { fsPath: string; text: string }[] {
		const defProps = (this.nodeType?.defaultProperties ?? []).filter(
			(p) =>
				!this.getProperty(p.name) &&
				!p.required &&
				p.name !== '#address-cells' &&
				p.name !== '#size-cells' &&
				p.name !== 'status',
		);

		const childDefaultProps = this.nodes.flatMap(
			(n) => n.defaultProperties,
		);

		if (!defProps.length && !childDefaultProps.length) {
			return [];
		}

		if (!defProps.length) {
			return childDefaultProps;
		}

		const lastDefinition = this.definitions.at(-1)!;

		const fsPath = fsPathToVirtualFsPath(
			lastDefinition.firstToken.fsPath,
			toRange(lastDefinition),
		);

		return [
			{
				fsPath,
				text: `&{${this.pathString}} {
		${defProps
			.map((p) => {
				if (p.default === undefined) {
					return;
				}

				const arrayDefault = Array.isArray(p.default)
					? p.default
					: [p.default];
				switch (p.type) {
					case 'array':
					case 'uint8-array':
					case 'int':
						return `${p.name} = <${arrayDefault.map((v) => v.toString()).join(' ')}>;`;
					case 'string':
					case 'string-array':
						return `${p.name} = ${arrayDefault.map((v) => `"${v.toString()}"`).join(', ')};`;
				}
			})
			.join(';\n')}
		};`,
			},
			...childDefaultProps,
		];
	}

	get properties() {
		return this._properties;
	}

	get deletedProperties() {
		return this._deletedProperties;
	}

	get nodes() {
		return this._nodes;
	}

	get subNodeTree(): Node[] {
		return [this, ...this.nodes.flatMap((n) => n.subNodeTree)];
	}

	get deletedNodes() {
		return this._deletedNodes;
	}

	get propertyNames() {
		return this._properties.map((property) => property.name);
	}

	hasNode(name: string, address?: number[]) {
		return this._nodes.some(
			(node) =>
				node.name === name &&
				(node.address === address ||
					node.address?.every((a, i) => address?.at(i) === a)),
		);
	}

	hasProperty(name: string) {
		return this._properties.some((property) => property.name === name);
	}

	getProperty(name: string) {
		return this._properties.find((property) => property.name === name);
	}

	deleteNode(name: string, by: DeleteNode, address?: number[]) {
		const index = this._nodes.findIndex(
			(node) =>
				node.name === name &&
				(node.address === address ||
					address?.every((a, i) => node.address?.at(i) === a)),
		);
		if (index === -1) return;

		this._deletedNodes.push({
			node: this._nodes[index],
			by,
		});

		this._nodes.splice(index, 1);
	}

	get root(): Node {
		return this.parent ? this.parent.root : this;
	}

	#phandle?: number;
	get phandle() {
		if (this.#phandle !== undefined) {
			return this.#phandle;
		}
		const phandleValue =
			this.getProperty('phandle')?.ast.values?.values.at(0)?.value;

		if (phandleValue instanceof ArrayValues) {
			const value = phandleValue.values.at(0)?.value;
			if (value instanceof NumberValue) {
				this.#phandle = value.value;
				return this.#phandle;
			}
		}
	}

	getAllPhandle(id: number): Node[] {
		if (id === this.phandle) {
			return [this, ...this._nodes.flatMap((n) => n.getAllPhandle(id))];
		}

		return this._nodes.flatMap((n) => n.getAllPhandle(id));
	}

	getPhandle(id: number): Node | undefined {
		if (this.phandle === id) {
			return this;
		}

		for (const n of this._nodes) {
			const phandle = n.getPhandle(id);
			if (phandle) {
				return phandle;
			}
		}
	}

	getNode(name: string, address?: number[], strict = true) {
		const isAddressNeeded =
			strict ||
			!!address ||
			this._nodes.filter((node) => node.name === name).length > 1;
		const index = this._nodes.findIndex(
			(node) =>
				node.name === name &&
				(!isAddressNeeded ||
					node.address === address ||
					node.address?.every((a, i) => address?.at(i) === a)),
		);
		if (index === -1) return;

		return this._nodes[index];
	}

	deleteProperty(name: string, by: DeleteProperty) {
		const index = this._properties.findIndex(
			(property) => property.name === name,
		);
		if (index === -1) return;

		this._deletedProperties.push({
			property: this._properties[index],
			by,
		});

		this._properties.splice(index, 1);
	}

	addNode(node: Node) {
		this._nodes.push(node);
	}

	addProperty(property: Property) {
		const index = this._properties.findIndex(
			(p) => p.name === property.name,
		);
		if (index === -1) {
			this._properties.push(property);
		} else {
			const replaced = this._properties.splice(index, 1)[0];
			this._properties.push(property);
			property.replaces = replaced;
			replaced.replacedBy = property;
		}

		if (property.name === 'compatible') {
			if (this.bindingLoader) {
				const t = this.bindingLoader.getNodeTypes(this);
				this._nodeTypes = t.type;
				this.missingBinding.push(...t.issues);
			} else {
				this._nodeTypes = [getStandardType(this)];
			}
		}
	}

	getChild(path: string[], strict = true): Node | undefined {
		if (path.length === 1 && path[0] === '/' && this.name === '/') {
			return this;
		}

		const copy = [...path];
		copy.splice(0, 1);
		const split = copy[0].split('@');
		const name = split[0];
		const address =
			split[1] !== undefined
				? split[1].split(',').map((v) => Number.parseInt(v, 16))
				: undefined;
		const myChild = this.getNode(name, address, strict);
		if (copy.length === 1 || !myChild) return myChild;

		return myChild.getChild(copy);
	}

	getChildFromScope(
		path: string[],
		inScope: (ast: ASTBase) => boolean,
	): Node | undefined {
		if (path.length === 1 && path[0] === this.fullName) return this;
		if (path[0] !== this.fullName) return undefined;
		const copy = [...path];
		copy.splice(0, 1);
		const myChild = [
			...this._nodes,
			...this._deletedNodes
				.filter((n) => !inScope(n.by))
				.map((n) => n.node),
		].find((node) => node.fullName === copy[0]);
		return myChild?.getChildFromScope(copy, inScope);
	}

	get fullName() {
		if (this.address !== undefined) {
			return `${this.name}@${this.address
				.map((v) => v.toString(16))
				.join(',')}`;
		}

		return this.name;
	}

	#regMappingsCache?: RegMapping[] | null;
	public regArray(macros: Map<string, MacroRegistryItem>) {
		if (this.#regMappingsCache !== undefined) return this.#regMappingsCache;
		const regProperty = this.getProperty('reg');
		if (!regProperty) {
			this.#regMappingsCache = null;
			return;
		}

		const addressCell = this.parentAddressCells(macros);
		const sizeCell = this.parentSizeCells(macros);

		const mapping: RegMapping[] = [];
		const values = flatNumberValues(regProperty.ast.values)?.reverse();
		let position = 0;
		while (values?.length) {
			const index = position++;
			const addressAst = Array.from({ length: addressCell }).map(() =>
				values.pop(),
			);

			const sizeCellAst = Array.from({ length: sizeCell }).map(() =>
				values.pop(),
			);

			if (
				![...addressAst, ...sizeCellAst].every(
					(item) => item instanceof Expression,
				)
			) {
				continue;
			}

			const startAddress = addressAst.map((v) =>
				(v as Expression).evaluate(macros),
			);

			const length = sizeCellAst.map((v) =>
				(v as Expression).evaluate(macros),
			);

			const firstToken = addressAst.at(0)?.firstToken;
			if (
				!firstToken ||
				![...startAddress, ...length].every(
					(item) => typeof item == 'number',
				)
			) {
				continue;
			}

			mapping.push({
				index,
				startAddress: startAddress,
				endAddress: addWords(startAddress, length),
				size: length,
				rangeTokens: createTokenIndex(
					firstToken,
					sizeCellAst.at(-1)?.lastToken ??
						addressAst.at(-1)?.lastToken,
				),
			});
		}

		this.#regMappingsCache = mapping;
		return this.#regMappingsCache;
	}

	#rangeMappingsCache?: RangeMapping[] | null;
	public rangeMap(
		macros: Map<string, MacroRegistryItem>,
	): RangeMapping[] | null {
		if (this.#rangeMappingsCache !== undefined)
			return this.#rangeMappingsCache;

		const rangeProperty = this.getProperty('ranges');
		if (!rangeProperty) {
			this.#rangeMappingsCache = null;
			return null;
		}

		const childSizeCell = this.sizeCells(macros);
		const childAddressCell = this.addressCells(macros);
		const parentAddressCell = this.parentAddressCells(macros);

		const mapping: RangeMapping[] = [];
		const values = flatNumberValues(rangeProperty.ast.values)?.reverse();
		while (values?.length) {
			const childAddressAst = Array.from({
				length: childAddressCell,
			}).map(() => values.pop());
			const parentAddressAst = Array.from({
				length: parentAddressCell,
			}).map(() => values.pop());
			const lengthAst = Array.from({ length: childSizeCell }).map(() =>
				values.pop(),
			);

			if (
				![...childAddressAst, ...parentAddressAst, ...lengthAst].every(
					(item) => item instanceof Expression,
				)
			) {
				continue;
			}

			const childAddress = childAddressAst.map((v) =>
				(v as Expression).evaluate(macros),
			);
			const parentAddress = parentAddressAst.map((v) =>
				(v as Expression).evaluate(macros),
			);
			const length = lengthAst.map((v) =>
				(v as Expression).evaluate(macros),
			);

			const firstToken = childAddressAst.at(0)?.firstToken;
			if (
				!firstToken ||
				![...childAddress, ...parentAddress, ...length].every(
					(item) => typeof item == 'number',
				)
			) {
				continue;
			}

			mapping.push({
				childAddress: childAddress as number[],
				parentAddress: parentAddress as number[],
				length: length as number[],
				rangeTokens: createTokenIndex(
					firstToken,
					lengthAst.at(-1)?.lastToken ?? firstToken,
				),
			});
		}

		this.#rangeMappingsCache = mapping;
		return this.#rangeMappingsCache;
	}

	#dmaRangeMappingsCache?: RangeMapping[] | null;
	public dmaRangeMap(
		macros: Map<string, MacroRegistryItem>,
	): RangeMapping[] | null {
		if (this.#dmaRangeMappingsCache !== undefined)
			return this.#dmaRangeMappingsCache;

		const rangeProperty = this.getProperty('dma-ranges');
		if (!rangeProperty) {
			this.#dmaRangeMappingsCache = null;
			return null;
		}

		const childSizeCell = this.sizeCells(macros);
		const childAddressCell = this.addressCells(macros);
		const parentAddressCell = this.parentAddressCells(macros);

		const mapping: RangeMapping[] = [];
		const values = flatNumberValues(rangeProperty.ast.values)?.reverse();
		while (values?.length) {
			const childAddressAst = Array.from({
				length: childAddressCell,
			}).map(() => values.pop());
			const parentAddressAst = Array.from({
				length: parentAddressCell,
			}).map(() => values.pop());
			const lengthAst = Array.from({ length: childSizeCell }).map(() =>
				values.pop(),
			);

			if (
				![...childAddressAst, ...parentAddressAst, ...lengthAst].every(
					(item) => item instanceof Expression,
				)
			) {
				continue;
			}

			const childAddress = childAddressAst.map((v) =>
				(v as Expression).evaluate(macros),
			);
			const parentAddress = parentAddressAst.map((v) =>
				(v as Expression).evaluate(macros),
			);
			const length = lengthAst.map((v) =>
				(v as Expression).evaluate(macros),
			);

			const firstToken = childAddressAst.at(0)?.firstToken;
			if (
				!firstToken ||
				![...childAddress, ...parentAddress, ...length].every(
					(item) => typeof item == 'number',
				)
			) {
				continue;
			}

			mapping.push({
				childAddress: childAddress as number[],
				parentAddress: parentAddress as number[],
				length: length as number[],
				rangeTokens: createTokenIndex(
					firstToken,
					lengthAst.at(-1)?.lastToken ?? firstToken,
				),
			});
		}

		this.#dmaRangeMappingsCache = mapping.length
			? mapping
			: (this.parent?.dmaRangeMap(macros) ?? []);
		return this.#dmaRangeMappingsCache;
	}

	public parentAddressCells(macros: Map<string, MacroRegistryItem>): number {
		return this.parent?.addressCells(macros) ?? 2;
	}

	public parentSizeCells(macros: Map<string, MacroRegistryItem>): number {
		return this.parent?.sizeCells(macros) ?? 1;
	}

	#addressCellsCache?: number;
	public addressCells(macros: Map<string, MacroRegistryItem>): number {
		if (this.#addressCellsCache !== undefined)
			return this.#addressCellsCache;
		const addressCells = this?.getProperty('#address-cells');
		this.#addressCellsCache = addressCells
			? (getU32ValueFromProperty(addressCells, 0, 0, macros) ?? 2)
			: 2;
		return this.#addressCellsCache;
	}

	#sizeCellsCache?: number;
	public sizeCells(macros: Map<string, MacroRegistryItem>): number {
		if (this.#sizeCellsCache !== undefined) return this.#sizeCellsCache;
		const sizeCells = this.getProperty('#size-cells');
		this.#sizeCellsCache = sizeCells
			? (getU32ValueFromProperty(sizeCells, 0, 0, macros) ?? 1)
			: 1;
		return this.#sizeCellsCache;
	}

	#mappedRegCache?: MappedReg[];
	public mappedReg(
		macros: Map<string, MacroRegistryItem>,
	): MappedReg[] | undefined {
		if (this.#mappedRegCache !== undefined) return this.#mappedRegCache;

		let p: Node | null | undefined = this.parent;
		const initialSpace = p ? addressSpaceOf(p) : this.root;

		const settled: MappedReg[] = [];
		let mapping: MappedReg[] = (this.regArray(macros) ?? []).map((reg) => ({
			startAddress: reg.startAddress,
			startAddressRaw: reg.startAddress,
			size: reg.size,
			endAddress: reg.endAddress,
			endAddressRaw: reg.endAddress,
			inMappingRange: false,
			regRangeTokens: {
				start: reg.rangeTokens.start,
				end: reg.rangeTokens.end,
			},
			missingMapping: false,
			index: reg.index,
			mappedTo: initialSpace,
		}));

		while (p && mapping.length) {
			// Empty `ranges;` is an identity mapping, so skip to the top of such a chain.
			p = addressSpaceOf(p);

			// At the root, the remaining entries are fully translated (`mappedTo` is `/`).
			if (!p.parent) {
				break;
			}

			const mappings = p.rangeMap(macros);
			const parentSpace = addressSpaceOf(p.parent);

			const results = mapping.flatMap((reg): MappedReg[] => {
				// The address stays in `p`'s child address space; `mappedTo` already says so.
				const stopped: MappedReg = {
					...reg,
					inMappingRange: false,
					mappingEnd: undefined,
					mappedAst: undefined,
				};

				if (!mappings?.length) {
					return [stopped];
				}

				const mappedAddress = findMappedAddress(
					mappings,
					reg.startAddress,
				);
				if (!mappedAddress.length) {
					stopped.missingMapping = true;
					return [stopped];
				}

				return mappedAddress.map((m) => {
					const endAddress = addWords(m.start, reg.size);
					return {
						...reg,
						startAddress: m.start,
						endAddress,
						inMappingRange: compareWords(endAddress, m.end) <= 0,
						mappingEnd: m.end,
						mappedAst: { range: m.range, fsPath: m.fsPath },
						mappedTo: parentSpace,
					};
				});
			});

			mapping = results.filter(
				(r) => !r.missingMapping && r.inMappingRange,
			);
			settled.push(
				...results.filter((r) => r.missingMapping || !r.inMappingRange),
			);
			p = p.parent;
		}

		// Keep `reg` property order; a pair matching several `ranges` entries stays grouped.
		this.#mappedRegCache = [...settled, ...mapping].sort(
			(a, b) => (a.index ?? 0) - (b.index ?? 0),
		);
		return this.#mappedRegCache;
	}

	get interruptsParent(): {
		interruptParent?: Property;
		parentInterruptNode: Node | null;
	} | null {
		if (this.getProperty('interrupts-extended')) {
			return null;
		}

		const zephyr = this.bindingLoader?.type === 'Zephyr';

		const interruptParent = this.getProperty('interrupt-parent');
		const parentInterruptNode = interruptParent
			? resolvePhandleNode(
					interruptParent?.ast.values?.values.at(0),
					this.root,
				)
			: !zephyr
				? this.parent
				: undefined;

		if (!zephyr || interruptParent) {
			return {
				interruptParent,
				parentInterruptNode: parentInterruptNode ?? null,
			};
		}

		if (parentInterruptNode) {
			return {
				interruptParent,
				parentInterruptNode: parentInterruptNode ?? null,
			};
		}

		return this.parent
			? this.parent.interruptsParent
			: { parentInterruptNode: this };
	}

	getNexusMapEntryMatch(
		specifier: string,
		macros: Map<string, MacroRegistryItem>,
		mappingValuesAst: (LabelRef | NodePathRef | Expression | NumberValue)[],
		address: number[] = [], // interrupts only
	) {
		const entry = new ASTBase(
			createTokenIndex(
				mappingValuesAst[0].firstToken,
				mappingValuesAst.at(-1)!.lastToken,
			),
		);
		const nexusMap = this.getNexusMap(specifier, macros);
		if (nexusMap) {
			const mappingValues = [
				...address.map(
					(a, i) => a & (nexusMap.mapMask.at(i) ?? 0xffffffff),
				),
				...mappingValuesAst.map<string>((v, i) => {
					const value =
						v instanceof Expression ? v.evaluate(macros) : v;
					return (
						typeof value === 'number'
							? value &
								(nexusMap.mapMask.at(i + address.length) ??
									0xffffffff)
							: value
					).toString();
				}),
			].join(':');
			const match = nexusMap.map.find(
				(m) =>
					m.mappingValues
						.map((v) =>
							(v instanceof Expression
								? v.evaluate(macros)
								: v
							).toString(),
						)
						.join(':') === mappingValues,
			);

			return {
				entry,
				match,
			};
		}
		return {
			entry,
		};
	}

	getNexusMap(
		specifier: string,
		macros: Map<string, MacroRegistryItem>,
	): { map: NexusMapEntry[]; mapMask: number[] } | undefined {
		const nexusMap = this.getProperty(`${specifier}-map`);
		const values = flatNumberValues(nexusMap?.ast.values);
		if (!values?.length) {
			return;
		}

		const root = this.root;
		const childSpecifierCells = this.getProperty(`#${specifier}-cells`);

		if (!childSpecifierCells) {
			return;
		}

		let childSpecifierCellsValue = getU32ValueFromProperty(
			childSpecifierCells,
			0,
			0,
			macros,
		);

		if (childSpecifierCellsValue == null) {
			return;
		}

		if (specifier === 'interrupt') {
			childSpecifierCellsValue += this.addressCells(macros);
		}

		const map: NexusMapEntry[] = [];

		let i = 0;
		while (i < values.length) {
			const mappingValues = values.slice(i, childSpecifierCellsValue + i);

			const mapItem: NexusMapEntry = {
				childCellCount: childSpecifierCellsValue,
				mappingValues: mappingValues,
			};
			map.push(mapItem);

			i += childSpecifierCellsValue;

			if (values.length < i + 1) {
				break;
			}
			mapItem.nodeAst = values[i];
			const specifierParent = resolvePhandleNode(mapItem.nodeAst, root);
			if (!specifierParent) {
				break;
			}

			mapItem.node = specifierParent;

			const parentSpecifierAddress = specifierParent.getProperty(
				`#${specifier}-cells`,
			);

			if (!parentSpecifierAddress) {
				return;
			}

			i++;

			let parentUnitAddressValue = getU32ValueFromProperty(
				parentSpecifierAddress,
				0,
				0,
				macros,
			);

			if (parentUnitAddressValue == null) {
				break;
			}

			if (specifier === 'interrupt') {
				parentUnitAddressValue += specifierParent.addressCells(macros);
			}

			mapItem.parentCellCount = parentUnitAddressValue;

			i += parentUnitAddressValue;
			if (values.length < i) {
				break;
			}

			mapItem.parentValues = values.slice(i - parentUnitAddressValue, i);
		}

		const mapMaskProperty = this.getProperty(`${specifier}-map-mask`);
		const mapMask = Array.from({
			length: childSpecifierCellsValue,
		}).map(
			(_, i) =>
				(mapMaskProperty
					? getU32ValueFromProperty(mapMaskProperty, 0, i, macros)
					: undefined) ?? 0xffffffff,
		);

		return { mapMask, map };
	}

	private uniqueLabels() {
		return Array.from(new Set(this.labels.map((l) => l.toString())));
	}

	hasOmitIfNoRef() {
		return this.implementations.some(
			(d) => d instanceof DtcChildNode && d.omitIfNoRef,
		);
	}

	toTooltipString(macros: Map<string, MacroRegistryItem>) {
		return `${this.uniqueLabels().join(' ')}${this.labels.length ? ' ' : ''}${
			this.fullName
		} {${this.properties.length ? '\n\t' : ''}${this.properties
			.map((p) => p.toPrettyString(macros))
			.join('\n\t')}${
			this.nodes.length
				? `\n\t${this.nodes
						.map((n) => `${n.fullName} { /* ... */ };`)
						.join('\n\t')}`
				: ''
		} 
};`;
	}

	toMarkupContent(macros: Map<string, MacroRegistryItem>): MarkupContent {
		return {
			kind: MarkupKind.Markdown,
			value: [
				'### Path',
				this.pathString,
				'### Current State',
				'```devicetree',
				this.toTooltipString(macros),
				'```',
				...(this.nodeType?.vendor
					? [
							'### Vendor',
							...(this.nodeType?.vendor
								? [this.nodeType?.vendor]
								: []),
						]
					: []),
				...(this.nodeType?.maintainers
					? ['### Maintainers', ...(this.nodeType?.maintainers ?? [])]
					: []),
				...(this.nodeType?.title
					? ['### Title', escapeMarkdown(this.nodeType?.title)]
					: []),
				...(this.nodeType?.description
					? [
							'### Description',
							escapeMarkdown(this.nodeType?.description),
						]
					: []),
				...(this.nodeType?.examples
					? [
							'### Examples',
							'```devicetree',
							...(this.nodeType?.examples ?? []),
							'```',
						]
					: []),
			].join('\n'),
		};
	}

	toFullString(
		macros: Map<string, MacroRegistryItem>,
		cwd?: string,
		level = 1,
	): string {
		const hasOmitIfNoRef = this.hasOmitIfNoRef();

		const isOmitted =
			hasOmitIfNoRef &&
			this.linkedRefLabels.length === 0 &&
			this.linkedNodeNamePaths.length === 0;

		if (isOmitted) {
			return `/* /omit-if-no-ref/ ${this.uniqueLabels().join(' ')}${this.labels.length ? ' ' : ''}${this.fullName} {${
				this.properties.length ? `\n${'\t'.repeat(level)}` : ''
			}${this.properties
				.map((p) => p.toString())
				.join(`\n${'\t'.repeat(level)}`)}${
				this.nodes.length
					? `\n${'\t'.repeat(level)}${this.nodes
							.map((n) => `${n.fullName} { ... };`)
							.join(`\n${'\t'.repeat(level)}`)}`
					: ''
			} 
${'\t'.repeat(level - 1)}}; */`;
		}

		return `${
			hasOmitIfNoRef
				? `/* /omit-if-no-ref/ */\n${'\t'.repeat(level - 1)}`
				: ''
		}${this.uniqueLabels().join(' ')}${this.labels.length ? ' ' : ''}${this.fullName} {${
			this.properties.length ? `\n${'\t'.repeat(level)}` : ''
		}${this.properties
			.map(
				(p) =>
					`${p.toPrettyString(macros, level)}\t/* ${cwd && p.ast.fsPath.startsWith(cwd) ? `./${relative(cwd, p.ast.fsPath)}` : p.ast.fsPath} */`,
			)
			.join(`\n${'\t'.repeat(level)}`)}${
			this.nodes.length
				? `${this.properties.length ? '\n\n' : '\n'}${'\t'.repeat(level)}${this.nodes
						.map((n) => n.toFullString(macros, cwd, level + 1))
						.join(`\n\n${'\t'.repeat(level)}`)}`
				: ''
		} 
${'\t'.repeat(level - 1)}};`;
	}

	serialize(
		result: Record<string, SerializedNode>,
		macros: Map<string, MacroRegistryItem>,
		inScope: (ast: ASTBase) => boolean = () => true,
	) {
		const mappedRegs = this.mappedReg(macros);
		const nodeAsts = this.implementations.filter(inScope);
		const nodeType = this.nodeType;
		result[this.pathString] = {
			nodeType:
				nodeType instanceof NodeType
					? {
							...nodeType,
							extends: Array.from(this.nodeType?.extends ?? []),
							properties: nodeType.properties.map((p) => ({
								name:
									typeof p.name === 'string'
										? p.name
										: p.name.toString(),
								nameIsRegex: typeof p.name !== 'string',
								allowedValues: p.allowedValues,
								type: p.type,
								description: p.description?.join('\n'),
								required: p.required(this) === 'required',
							})),
							zephyrBinding: nodeType.zephyrBinding,
							vendor: nodeType.vendor,
						}
					: undefined,
			issues: nodeAsts.flatMap((n) => n.serializeIssues),
			path: this.pathString,
			disabled: this.disabled,
			name: this.name,
			fullName: this.fullName,
			labels: Array.from(
				new Set(this.labels.filter(inScope).map((l) => l.label.value)),
			),
			nodes: nodeAsts.filter(inScope).map((d) => d.serialize(macros)),
			properties: this.properties
				.map((p) => p.serialize(macros, inScope))
				.filter((v) => !!v),
			childNodes: this.nodes
				.filter((n) => n.implementations.some(inScope))
				.map((n) => n.pathString),
			reg: mappedRegs?.map((mappedReg) => ({
				mappedStartAddress: mappedReg?.startAddress,
				mappedEndAddress: mappedReg?.endAddress,
				startAddress: mappedReg?.startAddressRaw,
				endAddress: mappedReg?.endAddressRaw,
				size: mappedReg?.size,
				inMappingRange: mappedReg?.inMappingRange,
				mappedTo: mappedReg?.mappedTo.pathString,
			})),
			interruptControllerMappings: this.interrupControlerMapping.map(
				(m) => ({
					cells: m.expressions.map((e) => e.serialize(macros)),
					path: m.node.pathString,
					property: m.property.ast.serialize(macros),
					specifierSpace: m.specifierSpace,
				}),
			),
			specifierNexusMappings: this.spesifierNexusMapping.map((m) => ({
				cells: m.expressions.map((e) => e.serialize(macros)),
				path: m.node.pathString,
				propertyNodePath: m.property.parent.pathString,
				property: m.property.ast.serialize(macros),
				specifierSpace: m.specifierSpace,
			})),
			nexusMaps:
				this.properties
					.filter((p) => !!p.name.match(/^(?!no-).*?-map$/))
					.flatMap((p) => {
						const specifier = p.name.split('-map', 1)[0];
						const map =
							this.getNexusMap(specifier, macros)?.map ?? [];

						return map.map(
							(m) =>
								({
									childCellCount: m.childCellCount,
									mappingValues: m.mappingValues.map((i) =>
										i.serialize(macros),
									),
									target: m.node?.pathString,
									targetAst: m.nodeAst?.serialize(macros),
									parentCellCount: m.parentCellCount,
									parentValues: m.parentValues?.map((i) =>
										i.serialize(macros),
									),
									specifierSpace: specifier,
								}) satisfies SerializedNexusMap,
						);
					}) ?? [],

			deletedProperties: this.deletedProperties
				.filter((p) => inScope(p.by))
				.map((n) => ({
					deleteAst: n.by.serialize(macros),
					deletedAst: n.property.serialize(macros, inScope),
				}))
				.filter((v) => !!v.deletedAst) as SerializedDeleteProperty[],
		};

		this.nodes
			.filter((n) => n.implementations.some(inScope))
			.forEach((n) => n.serialize(result, macros, inScope));
	}

	private get memoryRegionName(): string {
		if (
			this.parent?.name === '/' ||
			this.parent?.properties.some((p) => p.name === 'ranges')
		) {
			return this.parent.memoryRegionName;
		}

		return this.pathString;
	}

	getMemoryViews(macros: Map<string, MacroRegistryItem>): MemoryView[] {
		const sections: MemoryView[] = [];

		const regionName = this.memoryRegionName;
		if (this.properties.some((p) => p.name === 'reg')) {
			this.mappedReg(macros)?.forEach((reg) => {
				const start = reg.startAddress;
				const size = reg.size;
				sections.push({
					name: reg.missingMapping ? this.pathString : regionName,
					labels: Array.from(
						new Set(this.labels.map((l) => l.label.toString())),
					),
					nodePath: this.pathString,
					start,
					size,
					disabled: this.disabled,
				});
			});
		}

		sections.push(...this.nodes.flatMap((n) => n.getMemoryViews(macros)));

		return sections;
	}
}
