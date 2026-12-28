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

import { toCIdentifier } from '../../../../dtMacro/helpers';
import { Node } from '../../../../context/node';

export function dtChildRaw(node: Node | undefined, childName: string) {
	return node?.nodes.find((c) => toCIdentifier(c.name) === childName);
}

export function dtChildAddressRaw(node: Node | undefined, address: string) {
	if (address.length % 8 !== 0) {
		address = address.padStart(Math.ceil(address.length / 8) * 8, '0');
	}

	return node?.nodes.find(
		(c) =>
			c.address &&
			c.address.map((v) => v.toString().padStart(8, '0')).join('') ==
				address,
	);
}
