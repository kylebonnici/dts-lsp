/*
 * Copyright 2025 Kyle Micallef Bonnici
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

import { Diagnostic, Position, Range } from 'vscode-languageserver-types';

export type SerializedAnyInternalValue =
	| SerializedLabelRef
	| SerializedNodePath
	| SerializedNumberValue
	| SerializedExpression;

export type BindingType = 'Zephyr' | 'DevicetreeOrg';

export type PartialBy<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;

export interface Context {
	ctxName?: string | number;
	cwd?: string;
	includePaths?: string[];
	dtsFile?: string;
	overlays?: string[];
	bindingType?: BindingType;
	zephyrBindings?: string[];
	deviceOrgTreeBindings?: string[];
	deviceOrgBindingsMetaSchema?: string[];
	lockRenameEdits?: string[];
	showFormattingErrorAsDiagnostics?: boolean;
	linuxKernelNameDiagnostics?: 'none' | 'info' | 'warn' | 'error';
	linuxKernelLabelDiagnostics?: 'none' | 'info' | 'warn' | 'error';
	compileCommands?: string;
	disableFileWatchers?: boolean;
	autoAddMissingPropertiesOnCompletion?: boolean;
}

export type IntegrationSettings = Omit<
	Settings,
	'contexts' | 'preferredContext'
>;

export type ResolvedContext = PartialBy<
	Required<Context>,
	'cwd' | 'bindingType' | 'compileCommands'
>;

export type ResolvedSettings = PartialBy<
	Required<Settings>,
	'cwd' | 'preferredContext' | 'defaultBindingType'
>;

export interface Settings {
	cwd?: string;
	defaultBindingType?: BindingType;
	defaultZephyrBindings?: string[];
	defaultDeviceOrgTreeBindings?: string[];
	defaultDeviceOrgBindingsMetaSchema?: string[];
	defaultIncludePaths?: string[];
	contexts?: ResolvedContext[];
	preferredContext?: string | number;
	defaultLockRenameEdits?: string[];
	defaultShowFormattingErrorAsDiagnostics?: boolean;
	defaultLinuxKernelNameDiagnostics?: 'none' | 'info' | 'warn' | 'error';
	defaultLinuxKernelLabelDiagnostics?: 'none' | 'info' | 'warn' | 'error';
	autoChangeContext?: boolean;
	allowAdhocContexts?: boolean;
	disableFileWatchers?: boolean;
	autoAddMissingPropertiesOnCompletion?: boolean;
}

export type ContextType = 'Ad Hoc' | 'User' | '3rd Party';
export interface ContextListItem {
	ctxNames: string[];
	id: string;
	mainDtsPath: File;
	overlays: File[];
	settings: PartialBy<Context, 'ctxName'>;
	active: boolean;
	type: ContextType;
}

export interface File {
	fsPath: string;
	includes: File[];
}

export type PropertyType =
	| 'STRING'
	| 'BYTESTRING'
	| 'ARRAY_VALUE'
	| 'LABEL_REF'
	| 'NODE_PATH'
	| 'NUMBER_VALUE'
	| 'EXPRESSION';

export interface SerializedASTBase {
	readonly url: string;
	readonly range: Range;
	readonly issues: Diagnostic[];
}

export interface SerializedStringValue extends SerializedASTBase {
	readonly type: 'STRING';
	readonly value: string;
}

export interface SerializedByteString extends SerializedASTBase {
	readonly type: 'BYTESTRING';
	readonly values: (SerializedNumberValue | SerializedExpression | null)[];
}

export interface SerializedArrayValue extends SerializedASTBase {
	readonly type: 'ARRAY_VALUE';
	readonly value: (SerializedAnyInternalValue | null)[];
}

export interface SerializedLabelRef extends SerializedASTBase {
	readonly type: 'LABEL_REF';
	readonly label: string | null;
	readonly nodePath: string | null;
}

export interface SerializedNodePath extends SerializedASTBase {
	readonly type: 'NODE_PATH';
	readonly nodePath: string | null;
}

export interface SerializedExpressionBase extends SerializedASTBase {
	readonly value: string;
	readonly evaluated: number | string;
}

export interface SerializedNumberValue extends SerializedExpressionBase {
	readonly type: 'NUMBER_VALUE';
	readonly evaluated: number;
}

export interface SerializedExpression extends SerializedExpressionBase {
	readonly type: 'EXPRESSION';
}

export type SerializedPropertyValue =
	| SerializedStringValue
	| SerializedByteString
	| SerializedArrayValue
	| SerializedLabelRef
	| SerializedNodePath
	| SerializedExpression
	| SerializedNumberValue
	| null;

export interface SerializedPropertyName extends SerializedASTBase {
	readonly value: string;
}

export type SerializedNexusMapEntry = {
	mappingValuesAst: SerializedAnyInternalValue[];
	specifierSpace?: string;
	target: string;
	cellCount: number;
	mapItem?: SerializedNexusMap;
};

export interface SerializedProperty extends SerializedASTBase {
	readonly replaces: (Omit<SerializedASTBase, 'issues'> &
		Pick<SerializedProperty, 'values'>)[];
	readonly nexusMapEntry: SerializedNexusMapEntry[];
	readonly name: SerializedPropertyName;
	readonly values?: SerializedPropertyValue[] | null;
	readonly nodePath: string;
}

export interface SerializedDeleteProperty {
	readonly deleteAst: SerializedASTBase;
	readonly deletedAst: SerializedProperty;
}

export type SerializedDtcProperty = Omit<
	SerializedProperty,
	'nexusMapEntry' | 'nodePath' | 'replaces'
>;

export type NodeType = 'ROOT' | 'REF' | 'CHILD';

export interface SerializedNodeAddress extends SerializedASTBase {
	readonly address: number[];
}

export interface SerializedFullNodeName extends SerializedASTBase {
	readonly fullName: string;
	readonly name: SerializedNodeName;
	readonly address: SerializedNodeAddress[] | null;
}

export interface SerializedNodeName extends SerializedASTBase {
	readonly name: string;
}

export type BindingPropertyType =
	| 'EMPTY'
	| 'U32'
	| 'U64'
	| 'STRING'
	| 'PROP_ENCODED_ARRAY'
	| 'STRINGLIST'
	| 'BYTESTRING'
	| 'UNKNOWN'
	| 'ANY';

export type TypeConfig = { types: BindingPropertyType[] };

export type SerializedBindingProperty = {
	name: string;
	nameIsRegex: boolean;
	allowedValues: (number | string)[] | undefined;
	type: TypeConfig[];
	description?: string;
	required: boolean;
};
export interface SerializedBinding {
	onBus?: string;
	bus?: string[];
	description?: string;
	maintainers?: string[];
	examples?: string[];
	cellsValues?: {
		specifier: string;
		values: string[];
	}[];
	bindingsPath?: string;
	compatible?: string;
	extends: string[];
	properties?: SerializedBindingProperty[];
	zephyrBinding?: ZephyrBindingYml;
	vendor?: string;
}

export type SerializedNodeBase =
	SerializedNodeRef | SerializedRootNode | SerializedChildNode;

export interface SerializedASTLabel {
	readonly value: string;
	readonly url: string;
	readonly range: Range;
	readonly issues: Diagnostic[];
}

export interface SerializedNodeRef extends SerializedASTBase {
	readonly type: 'REF';
	readonly name: SerializedLabelRef | SerializedNodePath | null;
	readonly properties: SerializedDtcProperty[];
	readonly nodes: SerializedNodeBase[];
	readonly labels: SerializedASTLabel[];
	readonly scopeOpen?: Position;
	readonly scopeClose?: Position;
}

export interface SerializedRootNode extends SerializedASTBase {
	readonly type: 'ROOT';
	readonly properties: SerializedDtcProperty[];
	readonly nodes: SerializedNodeBase[];
	readonly scopeOpen?: Position;
	readonly scopeClose?: Position;
}

export interface SerializedChildNode extends SerializedASTBase {
	readonly name: SerializedFullNodeName | null;
	readonly type: 'CHILD';
	readonly properties: SerializedDtcProperty[];
	readonly nodes: SerializedNodeBase[];
	readonly labels: SerializedASTLabel[];
	readonly scopeOpen?: Position;
	readonly scopeClose?: Position;
}

type SerializedMappedReg = {
	mappedStartAddress?: number[];
	startAddress?: number[];
	size?: number[];
	mappedEndAddress?: number[];
	endAddress?: number[];
	inMappingRange?: boolean;
	mappedTo?: string;
};

export type InterruptControllerSerializedMapping = {
	cells: (SerializedNumberValue | SerializedExpression)[];
	path: string;
	property: SerializedDtcProperty;
	specifierSpace?: string;
};

export type SerializedSpecifierNexusMeta = {
	cells: (SerializedNumberValue | SerializedExpression)[];
	path: string;
	property: SerializedDtcProperty;
	propertyNodePath: string;
	specifierSpace: string;
};

export type SerializedNode = {
	nodeType?: SerializedBinding;
	issues: Diagnostic[];
	path: string;
	name: string;
	fullName: string;
	disabled: boolean;
	labels: string[];
	nodes: SerializedNodeBase[];
	properties: SerializedProperty[];
	childNodes: string[];
	reg?: SerializedMappedReg[];
	interruptControllerMappings: InterruptControllerSerializedMapping[];
	specifierNexusMappings: SerializedSpecifierNexusMeta[];
	nexusMaps: SerializedNexusMap[];
	deletedProperties: SerializedDeleteProperty[];
};

export interface SerializedNexusMap {
	childCellCount: number;
	mappingValues: SerializedAnyInternalValue[];
	target?: string;
	targetAst?: SerializedAnyInternalValue;
	parentCellCount?: number;
	parentValues?: SerializedAnyInternalValue[];
	specifierSpace: string;
}

export type Actions = ClipboardActions;

export type ClipboardActions = {
	type:
		| 'dt_zephyr_macro_prop_node_alias'
		| 'dt_zephyr_macro_prop_node_path'
		| 'dt_zephyr_macro_prop_node_label'
		| 'dt_zephyr_macro_node_path'
		| 'dt_zephyr_macro_node_label'
		| 'path';
	data: string;
};

export type LocationResult = {
	nodePath: string;
	propertyName?: string;
};

export type EvaluatedMacro = { macro: string; evaluated: string | number };

export type MemoryView = {
	name: string;
	labels: string[];
	nodePath: string;
	disabled: boolean;
	start: number[];
	size: number[];
};

export type GroupedMemoryView = {
	name: string;
	partitions: Omit<MemoryView, 'name'>[];
	path: string;
};

export interface TreeNode {
	name: string;
	start: number[];
	size: number[];
	children: TreeNode[];
	path: string;
	disabled: boolean;
}

export interface DomainTree {
	name: string;
	children: TreeNode[];
	path: string;
}

interface BlockAllowList {
	'property-blocklist'?: string[];
	'property-allowlist'?: string[];
}

export interface ChildNodeInclude extends BlockAllowList {
	'child-binding'?: ChildNodeInclude;
}

interface Include extends BlockAllowList {
	name: string;
	'child-binding'?: ChildNodeInclude;
}

export type ZephyrPropertyType =
	| 'string'
	| 'int'
	| 'var-uint64'
	| 'boolean'
	| 'array'
	| 'uint8-array'
	| 'string-array'
	| 'phandle'
	| 'phandles'
	| 'phandle-array'
	| 'path'
	| 'compound';

export type CellSpecifier = `${string}-cells`;

export type ZephyrBindingsProperty = {
	name: string;
	required?: boolean;
	type?: ZephyrPropertyType;
	deprecated?: false;
	default?: string | number | (string | number)[];
	description?: string;
	enum?: (string | number)[];
	const?: string | number | (string | number)[];
	'specifier-space'?: string;
	min?: number;
	max?: number;
	'min-len'?: number;
	'max-len'?: number;
	'target-compatibles'?: string[];
	'target-on-bus'?: string;
};
export interface ZephyrBindingYml {
	filePath: string;
	include: Include[];
	rawInclude: Include[];
	title?: string;
	description?: string;
	compatible?: string;
	'child-binding'?: ZephyrBindingYml;
	bus?: string[];
	'on-bus'?: string;
	class?: string | string[];
	examples?: string[];
	properties?: {
		[key: string]: ZephyrBindingsProperty;
	};
	[key: CellSpecifier]: string[];
	extends?: string[]; // our entry to collaps include
	isChildBinding: boolean;
}

export interface PositionScopeInformation {
	inNode: boolean;
	inScope: Record<string, SerializedNode>;
	parentNode: string;
}

export type FormattingFlags = {
	baseFormattingRules: boolean;
	removeMacroMultiline: boolean;
	wrapLongLines: boolean;
	indentExpressions: boolean;
	removeEmptyReferences: boolean;
	removeEmptyNodes: boolean;
	removeEmptyRoots: boolean;
	removeDuplicateProperties: boolean;
	sortNodesAndProperties: boolean;
	sortNodesNodesBy: 'address' | 'name' | 'none';
	sortPropertiesAlphabetically: boolean;
};
