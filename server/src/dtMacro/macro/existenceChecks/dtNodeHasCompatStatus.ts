/*
 * Copyright 2026 Kyle Micallef Bonnici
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

import { ResolveMacroRequest } from '../../helpers';
import { Node } from '../../../context/node';
import { dtNodeHasCompatRaw } from '../raw/existenceChecks/dtNodeHasCompat';
import { dtNodeHasStatusRaw } from '../raw/existenceChecks/dtNodeHasStatus';

export async function dtNodeHasCompatStatus(
	{ macro, context, document, position }: ResolveMacroRequest,
	dtMacroToNode: (req: ResolveMacroRequest) => Promise<Node | undefined>,
): Promise<boolean | undefined> {
	if (
		macro.macro !== 'DT_NODE_HAS_COMPAT_STATUS' ||
		macro.args?.length !== 3
	) {
		return;
	}
	const node = await dtMacroToNode({
		document,
		macro: macro.args[0],
		context,
		position,
	});
	const compat = macro.args[1].macro;
	const status = macro.args[2].macro;
	return dtNodeHasCompatRaw(node, compat) && dtNodeHasStatusRaw(node, status);
}
