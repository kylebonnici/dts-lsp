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
import { ResolveMacroRequest } from '../../helpers';

export async function dtNodeLabelCompletions({
	context,
}: ResolveMacroRequest): Promise<CompletionItem[]> {
	const runtime = await context.getRuntime();

	return await Promise.all(
		runtime.rootNode.allDescendantsLabels.map(
			async (labelAssign) =>
				({
					label: labelAssign.label.value,
					kind: CompletionItemKind.Property,
					documentation: labelAssign.lastLinkedTo?.toMarkupContent(
						runtime.context.macros,
					),
				}) satisfies CompletionItem,
		) ?? [],
	);
}
