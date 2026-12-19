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

import { toCIdentifier } from 'src/dtMacro/helpers';
import { Node } from '../../../../context/node';

export function dtNodeHasCompatRaw(
	node: Node | undefined,
	compat: string,
): boolean | undefined {
	if (!node) return;
	const compatProp = node.properties.find((p) => p.name === 'compatible');
	if (!compatProp) {
		return false;
	}

	return compatProp.ast.quickValues?.some(
		(v) => typeof v === 'string' && toCIdentifier(v) === compat,
	);
}
