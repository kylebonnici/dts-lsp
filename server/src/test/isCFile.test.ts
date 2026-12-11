/*
 * Copyright 2026 Basalte bv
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

import { describe, test, expect } from '@jest/globals';
import { isCFile } from '../helpers';

describe('isCFile', () => {
	test.each(['.c', '.cc', '.cpp', '.cxx', '.h', '.hh', '.hpp', '.hxx'])(
		'%s source by extension',
		(ext) => {
			expect(isCFile(`/folder/file${ext}`)).toBe(true);
		},
	);

	test.each(['.dts', '.dtsi', '.overlay', '.yaml', '.inc', ''])(
		'%s is not C source by extension',
		(ext) => {
			expect(isCFile(`/folder/file${ext}`)).toBe(false);
		},
	);

	test.each(['c', 'cpp'])('language id %s', (languageId) => {
		expect(isCFile('/folder/file.inc', languageId)).toBe(true);
	});

	test('other language id falls back to the extension', () => {
		expect(isCFile('/folder/file.inc', 'devicetree')).toBe(false);
		expect(isCFile('/folder/file.h', 'plaintext')).toBe(true);
	});
});
