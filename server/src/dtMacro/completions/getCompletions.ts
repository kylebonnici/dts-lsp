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

import {
	CompletionItem,
	CompletionItemKind,
	InsertTextFormat,
	TextDocumentPositionParams,
} from 'vscode-languageserver';
import { TextDocument } from 'vscode-languageserver-textdocument';
import { ContextAware } from '../../runtimeEvaluator';
import {
	DTMacroInfo,
	genericBindingsBussesCompletion,
	genericBindingsClassesCompletion,
	genericBindingsCompletion,
	genericStatusEnumCompletion,
	getMacroAtPosition,
	ResolveMacroRequest,
} from '../helpers';
import { dtPhandleByIndex } from '../macro/properties/dtPhandleByIndex';
import { dtMacroToNode } from '../macro/dtMacroToNode';
import { dtPhandle } from '../macro/properties/dtPhandle';
import { dtAliasCompletions } from './nodes/dtAlias';
import { dtChildAddressCompletions, dtChildCompletions } from './nodes/dtChild';
import { dtNodeLabelCompletions } from './nodes/dtNodeLabel';
import { dtPathCompletions } from './nodes/dtPath';
import { dtRootCompletions } from './nodes/dtRoot';
import {
	allPhandleTypeArrayPropertyCompletion,
	chosenPropertyCompletion,
	genericPropertyCompletion,
	nonPhandelArrayPropertyCompletion,
	phandleArrayPropertyCompletion,
	phandlePropertyCompletion,
	phaPropertyCompletion,
	stringArrayPropertyCompletion,
	stringPropertyCompletion,
} from './genericPropHelpers';
import {
	getArrayIndexCountCompletion,
	getCellNameCompletion,
	getEnumValuesCompletion,
	getLabelIndexCountCompletion,
	getNameCompletion,
	resolveIndex,
} from './helpers';

function noopCompletion(): CompletionItem[] {
	return [];
}

type CompletionFnType = (
	request: ResolveMacroRequest,
	parentArgs: DTMacroInfo[],
) => CompletionItem[] | Promise<CompletionItem[]>;

type CompletionMeta = [string, CompletionFnType[] | CompletionFnType, boolean?];

const BUS_HELPERS: CompletionMeta[] = [
	['DT_BUS', [noopCompletion]],
	['DT_ON_BUS', [noopCompletion, genericBindingsBussesCompletion]],
];

const CHOSEN: CompletionMeta[] = [
	['DT_CHOSEN', [chosenPropertyCompletion]],
	['DT_HAS_CHOSEN', [chosenPropertyCompletion]],
];

const NODE_IDENTIFERERS_HELPERS: CompletionMeta[] = [
	['DT_ROOT', dtRootCompletions],
	['DT_PATH', [dtPathCompletions], true],
	['DT_NODELABEL', [dtNodeLabelCompletions]],
	[
		'DT_NODELABEL_C_TOKEN_BY_IDX',
		[noopCompletion, getLabelIndexCountCompletion],
	],
	['DT_NODELABEL_C_TOKEN', [noopCompletion]],
	['DT_ALIAS', [dtAliasCompletions]],
	['DT_HAS_ALIAS', [dtAliasCompletions]],
	['DT_NODE_HASH', [noopCompletion]],
	['DT_INST', [noopCompletion, genericBindingsCompletion]],
	['DT_PARENT', [noopCompletion]],
	['DT_GPARENT', [noopCompletion]],
	['DT_CHILD', [noopCompletion, dtChildCompletions]],
	['DT_CHILD_BY_UNIT_ADDR_INT', [noopCompletion, dtChildAddressCompletions]],
	['DT_COMPAT_GET_ANY_STATUS_OKAY', [genericBindingsCompletion]],
	['DT_NODE_PATH', [noopCompletion]],
	['DT_NODE_FULL_NAME', [noopCompletion]],
	['DT_NODE_FULL_NAME_UNQUOTED', [noopCompletion]],
	['DT_NODE_FULL_NAME_TOKEN', [noopCompletion]],
	['DT_NODE_FULL_NAME_UPPER_TOKEN', [noopCompletion]],
	['DT_NODE_CHILD_IDX', [noopCompletion]],
	['DT_CHILD_NUM', [noopCompletion]],
	['DT_CHILD_NUM_STATUS_OKAY', [noopCompletion]],
	[
		'DT_DESCENDANT_NUM_ON_BUS',
		[noopCompletion, genericBindingsBussesCompletion],
	],
	[
		'DT_DESCENDANT_NUM_ON_BUS_STATUS_OKAY',
		[noopCompletion, genericBindingsBussesCompletion],
	],
	['DT_SAME_NODE', [noopCompletion, noopCompletion]],
	['DT_NODELABEL_STRING_ARRAY', [noopCompletion]],
];

const EXISTANCE_CHECKS: CompletionMeta[] = [
	['DT_NODE_EXISTS', [noopCompletion]],
	['DT_NODE_HAS_STATUS', [noopCompletion, genericStatusEnumCompletion]],
	['DT_NODE_HAS_STATUS_OKAY', [noopCompletion]],
	['DT_HAS_COMPAT_STATUS_OKAY', [genericBindingsCompletion]],
	['DT_NUM_INST_STATUS_OKAY', [genericBindingsCompletion]],
	['DT_HAS_CLASS_STATUS_OKAY', [genericBindingsClassesCompletion]],
	['DT_NUM_CLASS_STATUS_OKAY', [genericBindingsClassesCompletion]],
	['DT_NODE_HAS_COMPAT', [noopCompletion, genericBindingsCompletion]],
	['DT_NODE_HAS_CLASS', [noopCompletion, genericBindingsClassesCompletion]],
	['DT_BINDING_COMPAT_TOKEN', [noopCompletion]],
	['DT_BINDING_COMPAT_UPPER_TOKEN', [noopCompletion]],
	['DT_BINDING_COMPAT_UNQUOTED', [noopCompletion]],
	[
		'DT_NODE_HAS_COMPAT_STATUS',
		[
			noopCompletion,
			genericBindingsCompletion,
			genericStatusEnumCompletion,
		],
	],
	['DT_NODE_HAS_PROP', [noopCompletion, genericPropertyCompletion]],
	[
		'DT_PHA_HAS_CELL_AT_IDX',
		[
			noopCompletion,
			phaPropertyCompletion,
			noopCompletion,
			(r, pa) => {
				return getCellNameCompletion(r, pa, resolveIndex(r, 2));
			},
		],
	],
	[
		'DT_PHA_HAS_CELL',
		[
			noopCompletion,
			phaPropertyCompletion,
			(r, pa) => {
				return getCellNameCompletion(r, pa, 0);
			},
		],
	],
	[
		'DT_FOREACH_PHA_CELL_BY_IDX',
		[
			noopCompletion,
			phaPropertyCompletion,
			getArrayIndexCountCompletion,
			noopCompletion,
		],
	],
	[
		'DT_FOREACH_PHA_CELL_BY_IDX_SEP',
		[
			noopCompletion,
			phaPropertyCompletion,
			getArrayIndexCountCompletion,
			noopCompletion,
			noopCompletion,
		],
	],
	[
		'DT_PHA_NUM_CELLS_BY_IDX',
		[noopCompletion, phaPropertyCompletion, getArrayIndexCountCompletion],
	],
	[
		'DT_PHA_ELEM_NAME_BY_IDX',
		[noopCompletion, phaPropertyCompletion, getArrayIndexCountCompletion],
	],
	[
		'DT_FOREACH_PHA_CELL_BY_NAME',
		[
			noopCompletion,
			phaPropertyCompletion,
			getNameCompletion,
			noopCompletion,
		],
	],
	[
		'DT_FOREACH_PHA_CELL_BY_NAME_SEP',
		[
			noopCompletion,
			phaPropertyCompletion,
			getNameCompletion,
			noopCompletion,
			noopCompletion,
		],
	],
	[
		'DT_PHA_NUM_CELLS_BY_NAME',
		[noopCompletion, phaPropertyCompletion, getNameCompletion],
	],
	[
		'DT_PHA_ELEM_IDX_BY_NAME',
		[noopCompletion, phaPropertyCompletion, getNameCompletion],
	],
];

const PROPERTY_ACCESSORS: CompletionMeta[] = [
	['DT_PROP', [noopCompletion, nonPhandelArrayPropertyCompletion]],
	['DT_PROP_LEN', [noopCompletion, nonPhandelArrayPropertyCompletion]],
	[
		'DT_PROP_LEN_OR',
		[noopCompletion, nonPhandelArrayPropertyCompletion, noopCompletion],
	],
	[
		'DT_PROP_HAS_IDX',
		[noopCompletion, nonPhandelArrayPropertyCompletion, noopCompletion],
	],
	[
		'DT_PROP_HAS_NAME',
		[noopCompletion, nonPhandelArrayPropertyCompletion, getNameCompletion],
	],
	[
		'DT_PROP_BY_IDX',
		[noopCompletion, nonPhandelArrayPropertyCompletion, noopCompletion],
	],
	['DT_PROP_LAST', [noopCompletion, nonPhandelArrayPropertyCompletion]],
	['DT_PROP_OR', [noopCompletion, nonPhandelArrayPropertyCompletion]],
	[
		'DT_ENUM_IDX_BY_IDX',
		[
			noopCompletion,
			nonPhandelArrayPropertyCompletion,
			getArrayIndexCountCompletion,
		],
	],
	['DT_ENUM_IDX', [noopCompletion, nonPhandelArrayPropertyCompletion]],
	[
		'DT_ENUM_IDX_BY_IDX_OR',
		[
			noopCompletion,
			nonPhandelArrayPropertyCompletion,
			getArrayIndexCountCompletion,
			noopCompletion,
		],
	],
	[
		'DT_ENUM_IDX_OR',
		[noopCompletion, nonPhandelArrayPropertyCompletion, noopCompletion],
	],
	[
		'DT_ENUM_HAS_VALUE_BY_IDX',
		[
			noopCompletion,
			nonPhandelArrayPropertyCompletion,
			getArrayIndexCountCompletion,
			getEnumValuesCompletion,
		],
	],
	[
		'DT_ENUM_HAS_VALUE',
		[
			noopCompletion,
			nonPhandelArrayPropertyCompletion,
			getEnumValuesCompletion,
		],
	],
	['DT_STRING_TOKEN', [noopCompletion, stringPropertyCompletion]],
	[
		'DT_STRING_TOKEN_OR',
		[noopCompletion, stringPropertyCompletion, noopCompletion],
	],
	['DT_STRING_UPPER_TOKEN', [noopCompletion, stringPropertyCompletion]],
	[
		'DT_STRING_UPPER_TOKEN_OR',
		[noopCompletion, stringPropertyCompletion, noopCompletion],
	],
	['DT_STRING_UNQUOTED', [noopCompletion, stringPropertyCompletion]],
	[
		'DT_STRING_UNQUOTED_OR',
		[noopCompletion, stringPropertyCompletion, noopCompletion],
	],
	[
		'DT_STRING_TOKEN_BY_IDX',
		[
			noopCompletion,
			stringArrayPropertyCompletion,
			getArrayIndexCountCompletion,
		],
	],
	[
		'DT_STRING_TOKEN_BY_IDX_OR',
		[
			noopCompletion,
			stringArrayPropertyCompletion,
			getArrayIndexCountCompletion,
			noopCompletion,
		],
	],
	[
		'DT_STRING_UPPER_TOKEN_BY_IDX',
		[
			noopCompletion,
			stringArrayPropertyCompletion,
			getArrayIndexCountCompletion,
		],
	],
	[
		'DT_STRING_UNQUOTED_BY_IDX',
		[
			noopCompletion,
			stringArrayPropertyCompletion,
			getArrayIndexCountCompletion,
		],
	],
	[
		'DT_PROP_BY_PHANDLE_IDX',
		[
			noopCompletion,
			allPhandleTypeArrayPropertyCompletion,
			getArrayIndexCountCompletion,
			(r, pa) =>
				genericPropertyCompletion(
					r,
					pa,
					(prop) => !prop.nexusMapsTo.length,
					() =>
						dtPhandleByIndex(
							{
								...r,
								macro: {
									macro: 'DT_PHANDLE_BY_IDX',
									args: pa.slice(0, 3),
								},
							},
							dtMacroToNode,
						),
				),
		],
	],
	[
		'DT_PROP_BY_PHANDLE_IDX_OR',
		[
			noopCompletion,
			allPhandleTypeArrayPropertyCompletion,
			getArrayIndexCountCompletion,
			(r, pa) =>
				genericPropertyCompletion(
					r,
					pa,
					(prop) => !prop.nexusMapsTo.length,
					() =>
						dtPhandleByIndex(
							{
								...r,
								macro: {
									macro: 'DT_PHANDLE_BY_IDX',
									args: pa.slice(0, 3),
								},
							},
							dtMacroToNode,
						),
				),
			noopCompletion,
		],
	],
	[
		'DT_PROP_BY_PHANDLE',
		[
			noopCompletion,
			phandlePropertyCompletion,
			(r, pa) =>
				genericPropertyCompletion(
					r,
					pa,
					(prop) => !prop.nexusMapsTo.length,
					() =>
						dtPhandle(
							{
								...r,
								macro: {
									macro: 'DT_PHANDLE',
									args: pa.slice(0, 2),
								},
							},
							dtMacroToNode,
						),
				),
			noopCompletion,
		],
	],
	[
		'DT_PHA_BY_IDX',
		[
			noopCompletion,
			phandleArrayPropertyCompletion,
			getArrayIndexCountCompletion,
			(r, pa) => {
				return getCellNameCompletion(r, pa, resolveIndex(r, 2));
			},
		],
	],
	[
		'DT_PHA_BY_IDX_OR',
		[
			noopCompletion,
			phandleArrayPropertyCompletion,
			getArrayIndexCountCompletion,
			(r, pa) => {
				return getCellNameCompletion(r, pa, resolveIndex(r, 2));
			},
			noopCompletion,
		],
	],
	[
		'DT_PHA',
		[
			noopCompletion,
			phandleArrayPropertyCompletion,
			(r, pa) => {
				return getCellNameCompletion(r, pa, 0);
			},
		],
	],
	[
		'DT_PHA_OR',
		[
			noopCompletion,
			phandleArrayPropertyCompletion,
			(r, pa) => {
				return getCellNameCompletion(r, pa, 0);
			},
			noopCompletion,
		],
	],
	[
		'DT_PHA_BY_NAME',
		[
			noopCompletion,
			phandleArrayPropertyCompletion,
			getNameCompletion,
			(r, pa) => {
				return getCellNameCompletion(r, pa, 0);
			},
		],
	],
	[
		'DT_PHA_BY_NAME_OR',
		[
			noopCompletion,
			phandleArrayPropertyCompletion,
			getNameCompletion,
			(r, pa) => {
				return getCellNameCompletion(r, pa, 0);
			},
			noopCompletion,
		],
	],
	[
		'DT_PHANDLE_BY_NAME',
		[noopCompletion, phandleArrayPropertyCompletion, getNameCompletion],
	],
	[
		'DT_PHANDLE_BY_IDX',
		[
			noopCompletion,
			phandleArrayPropertyCompletion,
			getArrayIndexCountCompletion,
		],
	],
	['DT_PHANDLE', [noopCompletion, phandleArrayPropertyCompletion]],
];

const MACROS: CompletionMeta[] = [
	['DT_BUS', [noopCompletion]],
	...BUS_HELPERS,
	...CHOSEN,
	...NODE_IDENTIFERERS_HELPERS,
	...EXISTANCE_CHECKS,
	...PROPERTY_ACCESSORS,
];

export async function getCompletions(
	location: TextDocumentPositionParams,
	context: ContextAware,
	document: TextDocument | undefined,
): Promise<CompletionItem[]> {
	if (!document) return [];

	const macro = getMacroAtPosition(document, location.position);

	if (!macro) {
		return [];
	}

	return (
		await dtMacroCompletions({
			document,
			context,
			macro,
			position: location.position,
		})
	).flat();
}

async function dtMacroCompletions(
	request: ResolveMacroRequest,
): Promise<CompletionItem[]> {
	const { macro } = request;

	return (
		await Promise.all(
			MACROS.flatMap(async ([m, argCompletion, isArgv]) => {
				if (macro.macro && m.startsWith(macro.macro)) {
					if (Array.isArray(argCompletion)) {
						return [
							{
								label: `${m}(...)`,
								insertText: `${m}(${Array.from({
									length: argCompletion.length,
								})
									.map((_, i) => `$${i + 1}`)
									.join(', ')})`,
								kind: CompletionItemKind.Function,
								insertTextFormat: InsertTextFormat.Snippet,
							} satisfies CompletionItem as CompletionItem,
						];
					} else {
						return argCompletion(request, macro.parent?.args ?? []);
					}
				}

				if (
					macro.parent?.macro !== m ||
					macro.argIndexInParent === undefined ||
					!macro.parent?.args?.length ||
					!Array.isArray(argCompletion)
				) {
					return [];
				}

				let fn = argCompletion.at(macro.argIndexInParent);
				fn ??= isArgv ? argCompletion.at(-1) : undefined;

				return (await fn?.(request, macro.parent.args)) ?? [];
			}),
		)
	).flat();
}
