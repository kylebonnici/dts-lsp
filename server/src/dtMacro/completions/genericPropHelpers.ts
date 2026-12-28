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
import { dtMacroToNode } from '../macro/dtMacroToNode';
import { DTMacroInfo, ResolveMacroRequest, toCIdentifier } from '../helpers';
import { Property } from '../../context/property';
import { Node } from '../../context/node';
import { StringValue } from '../../ast/dtc/values/string';

export function stringArrayPropertyCompletion(
	request: ResolveMacroRequest,
	parentArgs: DTMacroInfo[],
): Promise<CompletionItem[]> {
	return genericPropertyCompletion(request, parentArgs, (prop) => {
		const values = prop.ast.getFlatAstValues();
		return (
			!!values?.length &&
			values.every((value) => value instanceof StringValue)
		);
	});
}

export function phandlePropertyCompletion(
	request: ResolveMacroRequest,
	parentArgs: DTMacroInfo[],
): Promise<CompletionItem[]> {
	return genericPropertyCompletion(request, parentArgs, (prop) => {
		const propType =
			prop.parent.nodeType?.zephyrBinding?.properties?.[prop.name].type;
		return propType === 'phandle';
	});
}

export function phandleArrayPropertyCompletion(
	request: ResolveMacroRequest,
	parentArgs: DTMacroInfo[],
): Promise<CompletionItem[]> {
	return genericPropertyCompletion(request, parentArgs, (prop) => {
		const propType =
			prop.parent.nodeType?.zephyrBinding?.properties?.[prop.name].type;
		return propType === 'phandle-array';
	});
}

// phandle, phandles, phandle-array
export function allPhandleTypeArrayPropertyCompletion(
	request: ResolveMacroRequest,
	parentArgs: DTMacroInfo[],
): Promise<CompletionItem[]> {
	return genericPropertyCompletion(request, parentArgs, (prop) => {
		const propType =
			prop.parent.nodeType?.zephyrBinding?.properties?.[prop.name].type;
		return (
			propType === 'phandle' ||
			propType === 'phandles' ||
			propType === 'phandle-array'
		);
	});
}

export function stringPropertyCompletion(
	request: ResolveMacroRequest,
	parentArgs: DTMacroInfo[],
): Promise<CompletionItem[]> {
	return genericPropertyCompletion(request, parentArgs, (prop) => {
		const value = prop.ast.getFlatAstValues();
		return value?.length === 1 && value[0] instanceof StringValue;
	});
}

export function nonPhandelArrayPropertyCompletion(
	request: ResolveMacroRequest,
	parentArgs: DTMacroInfo[],
): Promise<CompletionItem[]> {
	return genericPropertyCompletion(
		request,
		parentArgs,
		(prop) => !prop.nexusMapsTo.length,
	);
}

export function phaPropertyCompletion(
	request: ResolveMacroRequest,
	parentArgs: DTMacroInfo[],
): Promise<CompletionItem[]> {
	return genericPropertyCompletion(
		request,
		parentArgs,
		(prop) => !!prop.nexusMapsTo.length,
	);
}

export async function chosenPropertyCompletion(
	request: ResolveMacroRequest,
	parentArgs: DTMacroInfo[],
): Promise<CompletionItem[]> {
	return genericPropertyCompletion(request, parentArgs, undefined, async () =>
		(await request.context.getRuntime()).rootNode.getChild(['/', 'chosen']),
	);
}

export async function genericPropertyCompletion(
	{ document, position, context }: ResolveMacroRequest,
	parentArgs: DTMacroInfo[],
	filter?: (property: Property) => boolean,
	fetchNode: (macro: DTMacroInfo) => Promise<Node | undefined> = (m) =>
		dtMacroToNode({ document, macro: m, context, position }),
): Promise<CompletionItem[]> {
	const node = await fetchNode(parentArgs[0]);

	const properties = filter
		? node?.properties.filter(filter)
		: node?.properties;

	return (
		properties?.map(
			(prop) =>
				({
					label: toCIdentifier(prop.name),
					kind: CompletionItemKind.Property,
					documentation: prop.toPrettyString(context.macros),
				}) satisfies CompletionItem,
		) ?? []
	);
}
