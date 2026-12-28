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

import { CompletionItem, CompletionItemKind } from 'vscode-languageserver';
import { DTMacroInfo, ResolveMacroRequest, toCIdentifier } from '../helpers';
import { dtMacroToNode } from '../../dtMacro/macro/dtMacroToNode';
import { evalExp } from '../../helpers';

export async function getEnumValuesCompletion(
	{ document, context, position }: ResolveMacroRequest,
	parentArgs: DTMacroInfo[],
) {
	const node = await dtMacroToNode({
		document,
		macro: parentArgs[0],
		context,
		position,
	});

	const property = node?.properties.find(
		(p) => toCIdentifier(p.name) === parentArgs.at(1)?.macro,
	);
	const enumValues =
		property?.parent.nodeType?.zephyrBinding?.properties?.[property.name]
			.enum;

	return (
		enumValues?.map((v) => ({
			label: toCIdentifier(v.toString()),
			kind: CompletionItemKind.Value,
		})) ?? []
	);
}

export async function getArrayIndexCountCompletion(
	{ document, context, position }: ResolveMacroRequest,
	parentArgs: DTMacroInfo[],
) {
	const node = await dtMacroToNode({
		document,
		macro: parentArgs[0],
		context,
		position,
	});

	const property = node?.properties.find(
		(p) => toCIdentifier(p.name) === parentArgs.at(1)?.macro,
	);
	const propertyType =
		property?.parent.nodeType?.zephyrBinding?.properties?.[property.name]
			.type;

	let length = -1;
	switch (propertyType) {
		case 'phandle':
		case 'string':
		case 'int':
		case 'var-uint64':
			length = 1;
			break;
		case 'array':
		case 'phandles':
		case 'uint8-array':
		case 'string-array':
			length = property?.ast.getFlatAstValues()?.length ?? 0;
			break;
		case 'phandle-array':
			length = property?.nexusMapsTo.length ?? -1;
			break;
		default:
			length = -1;
	}

	return (
		Array.from({ length }).map((_, i) => ({
			label: i.toString(),
			kind: CompletionItemKind.Value,
		})) ?? []
	);
}

export async function getLabelIndexCountCompletion(
	{ document, context, position }: ResolveMacroRequest,
	parentArgs: DTMacroInfo[],
) {
	const node = await dtMacroToNode({
		document,
		macro: parentArgs[0],
		context,
		position,
	});

	const length = node?.labels.length ?? 0;

	return (
		Array.from({ length }).map((_, i) => ({
			label: i.toString(),
			kind: CompletionItemKind.Value,
		})) ?? []
	);
}

export async function getNameCompletion(
	{ document, context, position }: ResolveMacroRequest,
	parentArgs: DTMacroInfo[],
) {
	const node = await dtMacroToNode({
		document,
		macro: parentArgs[0],
		context,
		position,
	});

	const property = node?.properties.find(
		(p) => toCIdentifier(p.name) === parentArgs.at(1)?.macro,
	);

	const specifierSpace = property?.nexusMapsTo.at(0)?.specifierSpace;
	const nameValues = specifierSpace
		? property.parent.getProperty(`${specifierSpace}-names`)?.ast
				.quickValues
		: undefined;

	return (
		nameValues
			?.filter((n) => typeof n === 'string')
			?.map(
				(name) =>
					({
						label: name,
						kind: CompletionItemKind.Property,
					}) satisfies CompletionItem,
			) ?? []
	);
}

export function resolveIndex(r: ResolveMacroRequest, indexInParent: number) {
	const idx = r.macro.parent?.args
		? evalExp(r.macro.parent.args[indexInParent].macro)
		: undefined;

	if (typeof idx === 'number') {
		return idx;
	}
}

export async function getCellNameCompletion(
	{ macro, document, context, position }: ResolveMacroRequest,
	parentArgs: DTMacroInfo[],
	mappingIndex: number | string | undefined,
) {
	if (mappingIndex === undefined) {
		return [];
	}

	const node = await dtMacroToNode({
		document,
		macro: parentArgs[0],
		context,
		position,
	});

	const property = node?.properties.find(
		(p) => toCIdentifier(p.name) === macro.parent?.args?.at(1)?.macro,
	);

	let idx = 0;
	if (typeof mappingIndex === 'string') {
		const specifierSpace = property?.nexusMapsTo.at(0)?.specifierSpace;
		const nameValues = specifierSpace
			? property.parent.getProperty(`${specifierSpace}-names`)?.ast
					.quickValues
			: undefined;

		idx =
			nameValues?.findIndex(
				(name) =>
					typeof name === 'string' &&
					name.toLowerCase() === mappingIndex,
			) ?? -1;

		if (idx === -1) {
			return [];
		}
	}

	const nexusMapping = property?.nexusMapsTo.at(idx);
	const cellNames = nexusMapping?.target.nodeType?.cellsValues?.find(
		(c) =>
			nexusMapping.specifierSpace &&
			c.specifier === nexusMapping.specifierSpace,
	);

	return (
		cellNames?.values.map(
			(cellName) =>
				({
					label: toCIdentifier(cellName),
					kind: CompletionItemKind.Property,
				}) satisfies CompletionItem,
		) ?? []
	);
}
