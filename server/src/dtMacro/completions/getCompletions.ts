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
import { getMacroAtPosition, ResolveMacroRequest } from '../helpers';
import { dtAliasCompletions } from './nodes/dtAlias';
import { dtChildCompletions } from './nodes/dtChild';
import { dtCompatGetStatusOkCompletions } from './nodes/dtCompatGetStatusOk';
import { dtInstCompletions } from './nodes/dtInst';
import { dtNodeLabelCompletions } from './nodes/dtNodeLabel';
import { dtPathCompletions } from './nodes/dtPath';
import { dtRootCompletions } from './nodes/dtRoot';
import { dtSameNodeCompletions } from './nodes/dtSameNode';
import { dtEnumHasValueCompletions } from './property/dtEnumHasValue';
import { dtEnumHasValueByIndexCompletions } from './property/dtEnumHasValueByIndex';
import { dtEnumIndexCompletions } from './property/dtEnumIndex';
import { dtEnumIndexByIndexCompletions } from './property/dtEnumIndexByIndex';
import { dtEnumIndexByIndexOrCompletions } from './property/dtEnumIndexByIndexOr';
import { dtEnumIndexOrCompletions } from './property/dtEnumIndexOr';
import { dtPhaCompletions } from './property/dtPha';
import { dtPhaByIndexCompletions } from './property/dtPhaByIndex';
import { dtPhaByNameCompletions } from './property/dtPhaByName';
import { dtPhaByNameOrCompletions } from './property/dtPhaByNameOr';
import { dtPhaOrCompletions } from './property/dtPhaOr';
import { dtPhandleCompletions } from './property/dtPhandle';
import { dtPhandleByIndexCompletions } from './property/dtPhandleByIndex';
import { dtPhandleByNameCompletions } from './property/dtPhandleByName';
import { dtPropCompletions } from './property/dtProp';
import { dtPropByIndexCompletions } from './property/dtPropByIndex';
import { dtPropByPhaIndexCompletions } from './property/dtPropByPhaIndex';
import { dtPropByPhaCompletions } from './property/dtPropByPha';
import { dtPropByPhaIndexOrCompletions } from './property/dtPropByPhaIndexOr';
import { dtPropHasIndexCompletions } from './property/dtPropHasIndex';
import { dtPropHasNameCompletions } from './property/dtPropHasName';
import { dtPropLastCompletions } from './property/dtPropLast';
import { dtPropLenCompletions } from './property/dtPropLen';
import { dtPropLenOrCompletions } from './property/dtPropLenOr';
import { dtPropOrCompletions } from './property/dtPropOr';
import { dtStringTokenCompletions } from './property/dtStringToken';
import { dtStringTokenByIndexCompletions } from './property/dtStringTokenByIndex';
import { dtStringTokenOrCompletions } from './property/dtStringTokenOr';
import { dtStringUnquotedCompletions } from './property/dtStringUnquoted';
import { dtStringUnquotedByIndexCompletions } from './property/dtStringUnquotedByIndex';
import { dtStringUnquotedOrCompletions } from './property/dtStringUnquotedOr';
import { dtStringUpperTokenCompletions } from './property/dtStringUpperToken';
import { dtStringUpperTokenByIndexCompletions } from './property/dtStringUpperTokenByIndex';
import { dtStringUpperTokenOrCompletions } from './property/dtStringUpperTokenOr';
import { dtOnBusCompletions } from './bus/dtOnBus';
import { dtChosenCompletions } from './chosen/dtChosen';
import { dtHasChosenCompletions } from './chosen/dtHasChosen';

const MACRO_ONLY = [
	'DT_BUS',
	//
	'DT_CHILD_NUM',
	'DT_CHILD_NUM_STATUS_OKAY',
	'DT_GPARENT',
	'DT_HAS_ALIAS',
	'DT_NODE_CHILD_IDX',
	'DT_NODE_FULL_NAME',
	'DT_NODE_FULL_NAME_TOKEN',
	'DT_NODE_FULL_NAME_UNQUOTED',
	'DT_NODE_FULL_NAME_UPPER_TOKEN',
	'DT_NODE_HASH',
	'DT_NODE_PATH',
	'DT_NODELABEL_STRING_ARRAY',
	'DT_PARENT',
	//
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
		await Promise.all(
			[
				dtOnBusCompletions,
				//
				dtChosenCompletions,
				dtHasChosenCompletions,
				//
				dtAliasCompletions,
				dtChildCompletions,
				dtCompatGetStatusOkCompletions,
				dtInstCompletions,
				dtMacroOnlyCompletions,
				dtNodeLabelCompletions,
				dtPathCompletions,
				dtRootCompletions,
				dtSameNodeCompletions,
				//
				dtEnumHasValueByIndexCompletions,
				dtEnumHasValueCompletions,
				dtEnumIndexByIndexCompletions,
				dtEnumIndexByIndexOrCompletions,
				dtEnumIndexCompletions,
				dtEnumIndexOrCompletions,
				dtPhaByIndexCompletions,
				dtPhaByNameCompletions,
				dtPhaByNameOrCompletions,
				dtPhaCompletions,
				dtPhandleByIndexCompletions,
				dtPhandleByNameCompletions,
				dtPhandleCompletions,
				dtPhaOrCompletions,
				dtPropByIndexCompletions,
				dtPropByPhaCompletions,
				dtPropByPhaIndexCompletions,
				dtPropByPhaIndexOrCompletions,
				dtPropCompletions,
				dtPropHasIndexCompletions,
				dtPropHasNameCompletions,
				dtPropLastCompletions,
				dtPropLenCompletions,
				dtPropLenOrCompletions,
				dtPropOrCompletions,
				dtStringTokenCompletions,
				dtStringTokenByIndexCompletions,
				dtStringTokenOrCompletions,
				dtStringUnquotedCompletions,
				dtStringUnquotedByIndexCompletions,
				dtStringUnquotedOrCompletions,
				dtStringUpperTokenCompletions,
				dtStringUpperTokenByIndexCompletions,
				dtStringUpperTokenOrCompletions,
			].flatMap(
				async (fn) =>
					await fn({
						document,
						context,
						macro,
						position: location.position,
					}),
			),
		)
	).flat();
}

function dtMacroOnlyCompletions({
	macro,
}: ResolveMacroRequest): CompletionItem[] {
	if (!macro.macro) {
		return [];
	}
	return MACRO_ONLY.filter((m) => m.startsWith(macro.macro)).map(
		(m) =>
			({
				label: `${m}(...)`,
				insertText: `${m}($1)`,
				kind: CompletionItemKind.Function,
				insertTextFormat: InsertTextFormat.Snippet,
			}) satisfies CompletionItem,
	);
}
