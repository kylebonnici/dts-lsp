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

import { Node } from '../../../context/node';
import { ResolveMacroRequest } from '../../helpers';
import { dtChildAddressRaw, dtChildRaw } from '../raw/node/dtChild';

export async function dtChild(
	{ document, macro, context, position }: ResolveMacroRequest,
	dtMacroToNode: (
		resolveMacroRequest: ResolveMacroRequest,
	) => Promise<Node | undefined>,
) {
	if (macro.macro !== 'DT_CHILD' || macro.args?.length !== 2) return;

	const node = await dtMacroToNode({
		document,
		macro: macro.args[0],
		context,
		position,
	});

	return dtChildRaw(node, macro.args[1].macro);
}

export async function dtChildAddress(
	{ document, macro, context, position }: ResolveMacroRequest,
	dtMacroToNode: (
		resolveMacroRequest: ResolveMacroRequest,
	) => Promise<Node | undefined>,
) {
	if (macro.macro !== 'DT_CHILD_BY_UNIT_ADDR_INT' || macro.args?.length !== 2)
		return;

	const node = await dtMacroToNode({
		document,
		macro: macro.args[0],
		context,
		position,
	});

	return dtChildAddressRaw(node, macro.args[1].macro);
}
