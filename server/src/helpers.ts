/*
 * Copyright 2024 Kyle Micallef Bonnici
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

import url from 'url';
import { createHash } from 'crypto';
import { isAbsolute, normalize, relative } from 'path';
import {
	Diagnostic,
	DiagnosticSeverity,
	DiagnosticTag,
	Position,
	Range,
	TextDocumentPositionParams,
	TextEdit,
} from 'vscode-languageserver';
import { TextDocument } from 'vscode-languageserver-textdocument';
import type { ASTBase } from './ast/base';
import {
	Issue,
	SearchableResult,
	SemanticTokenModifiers,
	SemanticTokenType,
	Token,
	tokenModifiers,
	tokenTypes,
	TokenIndexes,
	LexerToken,
	MacroRegistryItem,
	ContextId,
	SyntaxIssue,
	ContextIssues,
	StandardTypeIssue,
	CodeActionDiagnosticData,
	FileDiagnostic,
	RangeMapping,
	IssueTypes,
	FormattingIssues,
	FileDiagnosticWithEdits,
	IssueWithEdits,
	FileDiagnosticWithEdit,
} from './types';
import { ContextAware } from './runtimeEvaluator';
import { ResolvedContext, TypeConfig } from './types/index';
import { CMacroCall } from './ast/cPreprocessors/functionCall';
import { Comment, CommentBlock } from './ast/dtc/comment';
import { DtcBaseNode } from './ast/dtc/node';
import { DtcProperty } from './ast/dtc/property';
import { Include } from './ast/cPreprocessors/include';
import { Node } from './context/node';
import { Runtime } from './context/runtime';

export const toRangeWithTokenIndex = (
	start?: Token,
	end?: Token,
	inclusiveStart = true,
	inclusiveEnd = true,
): Range => {
	return {
		start: {
			line: start?.pos.line ?? 0,
			character: inclusiveStart
				? (start?.pos.col ?? 0)
				: (start?.pos.col ?? 0) + (start?.pos.len ?? 0),
		},
		end: {
			line: end?.pos.line ?? 0,
			character: inclusiveEnd
				? (end?.pos.col ?? 0) + (end?.pos.len ?? 0)
				: (end?.pos.col ?? 0),
		},
	};
};

export const tokensToString = (tokens: Token[]) => {
	return tokens
		.map((p, i) => {
			let v = p.value;
			if (p.pos.line === tokens.at(i + 1)?.pos.line) {
				return v.padEnd(tokens[i + 1].pos.col - p.pos.col, ' ');
			} else {
				return (v += '\n');
			}
		})
		.join('');
};

export const toPosition = (token: Token, end = true) => {
	return Position.create(
		token.pos.line,
		end ? token.pos.colEnd : token.pos.col,
	);
};

export const toRange = (slxBase: ASTBase) => {
	return toRangeWithTokenIndex(slxBase.firstToken, slxBase.lastToken);
};

export const getTokenTypes = (type: SemanticTokenType) => {
	return tokenTypes.findIndex((t) => t === type);
};

export const getTokenModifiers = (type: SemanticTokenModifiers) => {
	return tokenModifiers.findIndex((t) => t === type);
};

export const positionAfter = (
	token: Token,
	file: string,
	position: Position,
): boolean => {
	if (!isPathEqual(token.fsPath, file)) return false;

	if (position.line < token.pos.line) return false;

	if (position.line > token.pos.line) return true;

	return position.character >= token.pos.colEnd;
};

export const positionBefore = (
	token: Token,
	file: string,
	position: Position,
): boolean => {
	if (!isPathEqual(token.fsPath, file)) return false;

	if (position.line < token.pos.line) return true;

	if (position.line > token.pos.line) return false;

	return position.character < token.pos.col;
};

export const positionInBetween = (
	ast: ASTBase,
	file: string,
	position: Position,
): boolean => {
	const firstToken = ast.firstToken;
	const lastToken = ast.lastToken;
	return !!(
		(firstToken.pos.line < position.line ||
			(firstToken.pos.line === position.line &&
				firstToken.pos.col <= position.character)) &&
		(lastToken.pos.line > position.line ||
			(lastToken.pos.line === position.line &&
				lastToken.pos.colEnd >= position.character)) &&
		isPathEqual(ast.fsPath, file)
	);
};

export const isRangeInRange = (
	outerRange: Range,
	innerRange: Range,
): boolean => {
	const isPositionBeforeOrEqual = (a: Position, b: Position): boolean =>
		a.line < b.line || (a.line === b.line && a.character <= b.character);

	const isPositionAfterOrEqual = (a: Position, b: Position): boolean =>
		a.line > b.line || (a.line === b.line && a.character >= b.character);

	return (
		isPositionBeforeOrEqual(outerRange.start, innerRange.start) &&
		isPositionAfterOrEqual(outerRange.end, innerRange.end)
	);
};

export const positionSameLineAndNotAfter = (
	ast: ASTBase,
	file: string,
	position: Position,
): boolean => {
	const firstToken = ast.firstToken;
	const lastToken = ast.lastToken;

	return !!(
		ast.lastToken.value !== ';' &&
		(firstToken.pos.line === position.line ||
			lastToken.pos.line === position.line) &&
		position.character >= lastToken.pos.colEnd &&
		isPathEqual(ast.fsPath, file)
	);
};

export const isLastTokenOnLine = (
	tokens: Token[] | undefined,
	ast: ASTBase,
	position: Position,
) => {
	if (!tokens) {
		return false;
	}
	const lineTokens = tokens.filter((t) => t.pos.line === position.line);
	const lastLineToken = lineTokens.at(-1);
	if (lastLineToken && lastLineToken.pos.col >= position.character)
		return false; // we should have matched positionInBetween
	return ast.lastToken === lastLineToken;
};

export const getAstOnLine = (
	ast: ASTBase,
	file: string,
	position: Position,
) => {
	const children = ast.children;
	let deepestAstNode: ASTBase | undefined = ast;

	deepestAstNode = children.find((c) =>
		positionSameLineAndNotAfter(c, file, position),
	);

	return deepestAstNode;
};

export const getDeepestAstNodeInBetween = (
	ast: ASTBase,
	file: string,
	position: Position,
) => {
	let deepestAstNode: ASTBase | undefined = ast;
	let next: ASTBase | undefined = ast;
	while (next) {
		deepestAstNode = next;
		next = [...deepestAstNode.children]
			.reverse()
			.find((c) => positionInBetween(c, file, position));
	}
	return deepestAstNode;
};

export const getDeepestAstNodeAfter = (
	ast: ASTBase,
	file: string,
	position: Position,
) => {
	let deepestAstNode: ASTBase | undefined = ast;
	let next: ASTBase | undefined = ast;
	while (next) {
		deepestAstNode = next;
		next = [...deepestAstNode.children].find((c) =>
			positionBefore(c.lastToken, file, position),
		);
	}
	return deepestAstNode === ast ? undefined : deepestAstNode;
};

export const getDeepestAstNodeBefore = (
	ast: ASTBase,
	file: string,
	position: Position,
) => {
	let deepestAstNode: ASTBase | undefined = ast;
	let next: ASTBase | undefined = ast;
	while (next) {
		deepestAstNode = next;
		next = [...deepestAstNode.children]
			.reverse()
			.find((c) => positionAfter(c.firstToken, file, position));
	}
	return deepestAstNode === ast ? undefined : deepestAstNode;
};

export const VIRTUAL_DOC = '#virtual';
export const isVirtualFsPath = (fsPath: string) => fsPath.includes(VIRTUAL_DOC);

export const fsPathToVirtualFsPath = (fsPath: string, range: Range) =>
	`${fsPath}?loc=${range.start.line}:${range.start.character}-${range.end.line}:${range.end.character}${VIRTUAL_DOC}`;

export const convertVirtualFsPathToDocumentFsPath = (fsPath: string) => {
	if (!isVirtualFsPath(fsPath)) return;

	const [docFsPath, rangeRaw] = fsPath.split('?');
	const [startRaw, endRaw] = rangeRaw
		.replace('loc=', '')
		.replace(VIRTUAL_DOC, '')
		.split('-');
	const [startLine, startCol] = startRaw.split(':');
	const [endLine, endCol] = endRaw.split(':');

	return {
		fsPath: docFsPath,
		range: Range.create(
			Position.create(
				Number.parseInt(startLine),
				Number.parseInt(startCol),
			),
			Position.create(Number.parseInt(endLine), Number.parseInt(endCol)),
		),
	};
};

const convertVirtualIssue = <T extends IssueTypes>(issue: Issue<T>) => {
	const virtualDoc = convertVirtualFsPathToDocumentFsPath(issue.fsPath);
	if (!virtualDoc) return;

	issue.range = virtualDoc.range;
	issue.fsPath = virtualDoc?.fsPath;
	issue.virtual = true;
	issue.linkedTo = issue.linkedTo.map(({ range, fsPath }) => {
		const linkedIssueVirtualDoc =
			convertVirtualFsPathToDocumentFsPath(fsPath);
		return {
			range: linkedIssueVirtualDoc?.range ?? range,
			fsPath: linkedIssueVirtualDoc?.fsPath ?? fsPath,
			templateStrings: [],
		};
	});
};

export const genSyntaxDiagnostic = (
	issues: SyntaxIssue | SyntaxIssue[],
	start: Token,
	end: Token | undefined = start,
	issueOwner: ASTBase | null,
	{
		severity = DiagnosticSeverity.Error,
		linkedTo = [],
		tags,
		templateStrings = [],
		edit,
		codeActionTitle,
		inclusiveStart,
		inclusiveEnd,
	}: {
		severity?: DiagnosticSeverity;
		linkedTo?: { range: Range; fsPath: string }[];
		tags?: DiagnosticTag[];
		templateStrings?: string[];
		edit?: TextEdit;
		codeActionTitle?: string;
		inclusiveStart?: boolean;
		inclusiveEnd?: boolean;
	} = {
		severity: DiagnosticSeverity.Error,
		linkedTo: [],
		templateStrings: [],
	},
): FileDiagnostic => {
	const issue: Issue<SyntaxIssue> = {
		issues: Array.isArray(issues) ? issues : [issues],
		range: toRangeWithTokenIndex(start, end, inclusiveStart, inclusiveEnd),
		fsPath: start.fsPath,
		severity,
		linkedTo: linkedTo.map(({ range, fsPath }) => {
			const convertedToDoc = convertVirtualFsPathToDocumentFsPath(fsPath);
			if (convertedToDoc) {
				return {
					...convertedToDoc,
					templateStrings: [],
				};
			}

			return {
				range,
				fsPath,
				templateStrings: [],
			};
		}),
		tags,
		templateStrings,
		edit,
		codeActionTitle,
	};

	convertVirtualIssue(issue);

	let diagnostic: Diagnostic;

	const action = () => {
		diagnostic ??= {
			severity: issue.severity,
			range: issue.range,
			message: issue.issues
				? issue.issues.map(syntaxIssueToMessage).join(' or ')
				: '',
			source: 'devicetree',
			tags: issue.tags,
			data: {
				firstToken: {
					pos: start.pos,
					tokens: start.tokens,
					value: start.value,
				},
				lastToken: {
					pos: end.pos,
					tokens: end.tokens,
					value: end.value,
				},
				type: 'SyntaxIssue',
				items: issue.issues,
				edit: issue.edit,
				codeActionTitle: issue.codeActionTitle,
				virtual: !!issue.virtual,
			} satisfies CodeActionDiagnosticData,
		};
		return diagnostic;
	};

	issueOwner?.syntaxIssues.push(action);

	return {
		raw: issue,
		diagnostic: action,
	};
};

export const genContextDiagnostic = (
	issues: ContextIssues | ContextIssues[],
	start: Token,
	end: Token,
	issueOwner: ASTBase | null,
	{
		severity = DiagnosticSeverity.Error,
		linkedTo = [],
		tags,
		templateStrings = [],
		edit,
		codeActionTitle,
		linkedToTemplateStrings = [],
	}: {
		severity?: DiagnosticSeverity;
		linkedTo?: { range: Range; fsPath: string }[];
		tags?: DiagnosticTag[];
		templateStrings?: string[];
		edit?: TextEdit;
		codeActionTitle?: string;
		linkedToTemplateStrings?: string[][];
	} = {
		severity: DiagnosticSeverity.Error,
		linkedTo: [],
		templateStrings: [],
		linkedToTemplateStrings: [],
	},
): FileDiagnostic => {
	const issue: Issue<ContextIssues> = {
		issues: Array.isArray(issues) ? issues : [issues],
		range: toRangeWithTokenIndex(start, end),
		fsPath: start.fsPath,
		severity,
		linkedTo: linkedTo.map(({ range, fsPath }, i) => {
			const convertedToDoc = convertVirtualFsPathToDocumentFsPath(fsPath);
			if (convertedToDoc) {
				return {
					...convertedToDoc,
					templateStrings: [],
				};
			}

			return {
				range,
				fsPath,
				templateStrings: linkedToTemplateStrings.at(i) ?? [],
			};
		}),
		tags,
		templateStrings,
		edit,
		codeActionTitle,
	};

	convertVirtualIssue(issue);

	let diagnostic: Diagnostic;

	const action = () => {
		diagnostic ??= {
			severity: issue.severity,
			range: issue.range,
			message: contextIssuesToMessage(issue),
			source: 'devicetree',
			tags: issue.tags,
			relatedInformation: [
				...issue.linkedTo.map((element) => ({
					message: issue.issues
						.map((i) =>
							contextIssuesToLinkedMessage(
								i,
								element.templateStrings,
							),
						)
						.join(' or '),
					location: {
						uri: pathToFileURI(element.fsPath),
						range: element.range,
					},
				})),
			],
		};
		return diagnostic;
	};

	issueOwner?.resettableIssues.push(action);

	return {
		raw: issue,
		diagnostic: action,
	};
};

export const genStandardTypeDiagnostic = (
	issues: StandardTypeIssue | StandardTypeIssue[],
	start: Token,
	end: Token,
	issueOwner: ASTBase | ASTBase[] | null,
	{
		severity = DiagnosticSeverity.Error,
		linkedTo = [],
		tags,
		templateStrings = [],
		edit,
		codeActionTitle,
	}: {
		severity?: DiagnosticSeverity;
		linkedTo?: { range: Range; fsPath: string }[];
		tags?: DiagnosticTag[];
		templateStrings?: string[];
		edit?: TextEdit | TextEdit[];
		codeActionTitle?: string;
	} = {
		severity: DiagnosticSeverity.Error,
		linkedTo: [],
		templateStrings: [],
	},
): FileDiagnostic => {
	const issue: Issue<StandardTypeIssue> = {
		issues: Array.isArray(issues) ? issues : [issues],
		range: toRangeWithTokenIndex(start, end),
		severity,
		fsPath: start.fsPath,
		linkedTo: linkedTo.map(({ range, fsPath }) => {
			const convertedToDoc = convertVirtualFsPathToDocumentFsPath(fsPath);
			if (convertedToDoc) {
				return {
					...convertedToDoc,
					templateStrings: [],
				};
			}

			return {
				range,
				fsPath,
				templateStrings: [],
			};
		}),
		tags,
		templateStrings,
		edit,
		codeActionTitle,
	};

	convertVirtualIssue(issue);

	let diagnostic: Diagnostic;

	const action = () => {
		diagnostic ??= {
			severity: issue.severity,
			range: issue.range,
			message: standardTypeIssueIssuesToMessage(issue),
			relatedInformation: [
				...issue.linkedTo.map((element) => ({
					message: issue.issues
						.map(standardTypeToLinkedMessage)
						.join(' or '),
					location: {
						uri: pathToFileURI(element.fsPath),
						range: element.range,
					},
				})),
			],
			source: 'devicetree',
			tags: issue.tags,
			data: {
				type: 'StandardTypeIssue',
				firstToken: {
					pos: start.pos,
					tokens: start.tokens,
					value: start.value,
				},
				lastToken: {
					pos: end.pos,
					tokens: end.tokens,
					value: end.value,
				},
				edit: issue.edit,
				codeActionTitle: issue.codeActionTitle,
				items: issue.issues,
				virtual: !!issue.virtual,
			} satisfies CodeActionDiagnosticData,
		};
		return diagnostic;
	};

	if (Array.isArray(issueOwner)) {
		issueOwner.forEach((owner) => owner.resettableIssues.push(action));
	} else {
		issueOwner?.resettableIssues.push(action);
	}

	return {
		raw: issue,
		diagnostic: action,
	};
};

export function genFormattingDiagnostic(
	issues: FormattingIssues | FormattingIssues[],
	fsPath: string,
	start: Position,
	{
		severity,
		linkedTo,
		tags,
		templateStrings,
		edit,
		codeActionTitle,
	}: {
		severity?: DiagnosticSeverity;
		linkedTo?: { range: Range; fsPath: string }[];
		tags?: DiagnosticTag[];
		templateStrings?: string[];
		edit: TextEdit[];
		codeActionTitle: string | undefined;
	},
	end?: Position,
): FileDiagnosticWithEdits;
export function genFormattingDiagnostic(
	issues: FormattingIssues | FormattingIssues[],
	fsPath: string,
	start: Position,
	{
		severity,
		linkedTo,
		tags,
		templateStrings,
		edit,
		codeActionTitle,
	}: {
		severity?: DiagnosticSeverity;
		linkedTo?: { range: Range; fsPath: string }[];
		tags?: DiagnosticTag[];
		templateStrings?: string[];
		edit: TextEdit;
		codeActionTitle: string | undefined;
	},
	end?: Position,
): FileDiagnosticWithEdit;
export function genFormattingDiagnostic(
	issues: FormattingIssues | FormattingIssues[],
	fsPath: string,
	start: Position,
	{
		severity = DiagnosticSeverity.Warning,
		linkedTo = [],
		tags,
		templateStrings = [],
		edit,
		codeActionTitle,
	}: {
		severity?: DiagnosticSeverity;
		linkedTo?: { range: Range; fsPath: string }[];
		tags?: DiagnosticTag[];
		templateStrings?: string[];
		edit: TextEdit | TextEdit[];
		codeActionTitle: string | undefined;
	} = {
		severity: DiagnosticSeverity.Warning,
		linkedTo: [],
		templateStrings: [],
		edit: [],
		codeActionTitle: undefined,
	},
	end: Position = start,
): FileDiagnosticWithEdits | FileDiagnosticWithEdit {
	const issue: IssueWithEdits<FormattingIssues> = {
		issues: Array.isArray(issues) ? issues : [issues],
		range: Range.create(start, end),
		severity,
		fsPath,
		linkedTo: linkedTo.map(({ range, fsPath }) => ({
			range,
			fsPath,
			templateStrings: [],
		})),
		tags,
		templateStrings,
		edit,
		codeActionTitle,
		virtual: isVirtualFsPath(fsPath),
	};

	let diagnostic: Diagnostic;

	const action = () => {
		diagnostic ??= {
			severity: issue.severity,
			range: issue.range,
			message: formattingIssuesToMessage(issue),
			relatedInformation: [
				...issue.linkedTo.map((element) => ({
					message: issue.issues
						.map(formattingToLinkedMessage)
						.join(' or '),
					location: {
						uri: pathToFileURI(element.fsPath),
						range: element.range,
					},
				})),
			],
			source: 'devicetree',
			tags: issue.tags,
			data: {
				type: 'FormattingIssues',
				items: issue.issues,
				edit: issue.edit,
				codeActionTitle: issue.codeActionTitle,
				virtual: !!issue.virtual,
			} satisfies CodeActionDiagnosticData,
		};
		return diagnostic;
	};

	return {
		raw: issue,
		diagnostic: action,
	};
}

export const sortAstForScope = <T extends ASTBase>(
	ast: T[],
	context: ContextAware,
) => {
	const arrayCopy = [...ast];
	return arrayCopy.sort((a, b) => {
		const aSortKey = context.getSortKey(a);
		const bSortKey = context.getSortKey(b);
		if (aSortKey === undefined || bSortKey === undefined) {
			throw new Error('Sort keys must be set');
		}

		if (aSortKey !== bSortKey) {
			return aSortKey - bSortKey;
		}

		const aLastToken = a.lastToken;
		const bLastToken = b.lastToken;

		if (aLastToken.pos.line !== bLastToken.pos.line) {
			return aLastToken.pos.line - bLastToken.pos.line;
		}

		return aLastToken.pos.col - bLastToken.pos.col;
	});
};

export async function nodeFinder<T>(
	location: TextDocumentPositionParams,
	context: ContextAware | undefined,
	action: (
		result: SearchableResult | undefined,
		inScope: (ast: ASTBase) => boolean,
	) => T[] | Promise<T[]>,
): Promise<T[]> {
	const fsPath = fileURIToFsPath(location.textDocument.uri);

	if (!context) {
		return [];
	}

	const t = performance.now();
	const runtime = await context.getRuntime();

	let locationMeta: SearchableResult | undefined;
	let sortKey: number | undefined;

	const macro = runtime.context.allParsers
		.flatMap((p) => p.injectedMacros)
		.find((m) => positionInBetween(m, fsPath, location.position));
	if (macro) {
		locationMeta = {
			runtime,
			item: null,
			ast: getDeepestAstNodeInBetween(macro, fsPath, location.position),
		};
		sortKey = Number.MAX_SAFE_INTEGER;
	}

	if (!locationMeta) {
		locationMeta = runtime.getDeepestAstNode(fsPath, location.position);
		sortKey =
			context.getSortKey(locationMeta?.ast) ??
			context.getSortKeyFile(location.position, fsPath);
	}

	console.log(`search: ${performance.now() - t}ms`);

	const inScope = (ast: ASTBase) => {
		const position = location.position;
		if (isPathEqual(ast.fsPath, fsPath)) {
			const lastToken = ast.lastToken;
			return !!(
				lastToken.pos.line < position.line ||
				(lastToken.pos.line === position.line &&
					lastToken.pos.colEnd <= position.character)
			);
		}

		return (
			sortKey !== undefined && (context.getSortKey(ast) ?? -1) <= sortKey
		);
	};

	return action(locationMeta, inScope);
}

export function createTokenIndex(start: Token, end?: Token): TokenIndexes {
	return { start, end: end ?? start };
}

export const validToken = (token: Token | undefined, expected: LexerToken) =>
	token?.tokens.some((t) => t === expected);

export const validateValue =
	(
		expected: string,
		options?: { caseInsensitive?: boolean; allowPartial?: boolean },
	) =>
	(token: Token | undefined) =>
		token?.value &&
		(options?.caseInsensitive
			? expected.toLowerCase() === token.value.toLowerCase()
			: expected === token.value)
			? 'yes'
			: options?.allowPartial
				? validateValueStartsWith(expected)(token)
				: 'no';
export const validateToken =
	(expected: LexerToken) => (token: Token | undefined) =>
		token?.tokens.some((t) => t === expected) ? 'yes' : 'no';
export const validateValueStartsWith =
	(expected: string) => (token: Token | undefined) =>
		token?.value && expected.startsWith(token.value) ? 'partial' : 'no';

export const sameLine = (tokenA?: Token, tokenB?: Token) => {
	return (
		!!tokenA &&
		!!tokenB &&
		tokenA.pos.line === tokenB.pos.line &&
		isPathEqual(tokenA.fsPath, tokenB.fsPath)
	);
};

export const adjacentTokens = (tokenA?: Token, tokenB?: Token) => {
	if (
		tokenA?.tokens[0] === LexerToken.STRING &&
		tokenB?.tokens[0] === LexerToken.STRING &&
		((tokenA?.prevToken && tokenA.prevToken.value === tokenB?.value) ||
			(tokenB?.prevToken && tokenB.prevToken.value === tokenA?.value))
	) {
		return true;
	}

	return (
		!!tokenA &&
		!!tokenB &&
		tokenA.pos.colEnd === tokenB.pos.col &&
		sameLine(tokenA, tokenB)
	);
};

export const resolveContextFiles = (contextAware: ContextAware[]) => {
	return contextAware.map((c, index) => ({
		index,
		context: c,
		files: c.getContextFiles(),
	}));
};

export const findContext = (
	contextAware: ContextAware[],
	id: ContextId,
	activeContext?: ContextAware,
	preferredContext?: string | number,
) => {
	if ('id' in id) {
		const context = contextAware?.find((f) => f.id === id.id);
		if (context) {
			return context;
		}
		return;
	}

	if ('name' in id) {
		const context = contextAware?.find((f) => f.ctxNames.includes(id.name));
		if (context) {
			return context;
		}
		return;
	}

	if (activeContext?.getContextFiles().find((f) => isPathEqual(f, id.fsPath)))
		return activeContext;

	const contextFiles = resolveContextFiles(contextAware);

	return contextFiles
		.sort((a) => (a.context.id === preferredContext ? -1 : 0))
		.find((c) => c.files.some((p) => isPathEqual(p, id.fsPath)))?.context;
};

export const findContexts = (contextAware: ContextAware[], fsPath: string) => {
	const contextFiles = resolveContextFiles(contextAware);
	return contextFiles
		.filter((c) => c.files.some((p) => isPathEqual(p, fsPath)))
		.map((c) => c.context);
};

export const parseMacros = (line: string) => {
	// Regular expressions to match macro definitions
	const macroRegex = /^(\w+)\s+(.*)$/;
	const funcMacroRegex = /^(\w+)\(([^)]*)\)\s+(.*)$/;
	const variadicMacroRegex = /^(\w+)\(([^)]*),\s*\.\.\.\)\s+(.*)$/;

	let match;
	if ((match = variadicMacroRegex.exec(line))) {
		const [, , params, body] = match;
		const paramList = params.split(',').map((p) => p.trim());
		return (...args: string[]) => {
			let expanded = body;
			const vaArgs = args.slice(paramList.length).join(', ');
			paramList.forEach((param, index) => {
				expanded = expanded.replace(
					new RegExp(`(?<!#)#\\s*${param}\\b`, 'g'),
					`"${args[index] ?? ''}"`,
				);
			});
			expanded = expanded.replace(
				/(?<!#)#\s*__VA_ARGS__/g,
				`"${vaArgs}"`,
			);
			paramList.forEach((param, index) => {
				const regex = new RegExp(`\\b${param}\\b`, 'g');
				expanded = expanded.replace(regex, args[index] ?? '');
			});
			expanded = expanded.replace(/__VA_ARGS__/g, vaArgs);
			return expanded;
		};
	} else if ((match = funcMacroRegex.exec(line))) {
		const [, , params, body] = match;
		const paramList = params.split(',').map((p) => p.trim());
		return (...args: string[]) => {
			let expanded = body;
			paramList.forEach((param, index) => {
				expanded = expanded.replace(
					new RegExp(`(?<!#)#\\s*${param}\\b`, 'g'),
					`"${args[index] ?? ''}"`,
				);
			});
			paramList.forEach((param, index) => {
				const regex = new RegExp(`\\b${param}\\b`, 'g');
				expanded = expanded.replace(regex, args[index] ?? '');
			});
			return expanded;
		};
	} else if ((match = macroRegex.exec(line))) {
		const [, , body] = match;
		return body.trim();
	}
};

function splitArgsRespectingParens(argString: string) {
	if (!argString.trim()) return [];
	const args = [];
	let current = '';
	let depth = 0;
	for (let i = 0; i < argString.length; i++) {
		const c = argString[i];
		if (c === ',' && depth === 0) {
			args.push(current.trim());
			current = '';
		} else {
			if (c === '(') depth++;
			else if (c === ')') depth--;
			current += c;
		}
	}
	if (current.trim()) args.push(current.trim());
	return args;
}

let counter = 0; // impliments __counter__
export const expandMacros = (
	code: string,
	macrosResolvers: Map<string, MacroRegistryItem>,
): string => {
	const handleTokenConcatenation = (code: string): string => {
		return code.replace(/\s*##\s*/g, '');
	};
	let expandedCode = code;
	let prevCode;
	do {
		prevCode = expandedCode;
		expandedCode = handleTokenConcatenation(prevCode); // Handle ## operator
		expandedCode = expandedCode.replace(
			/\b(\w+)\(([^()]*(?:\([^()]*\)[^()]*)*)\)|\b(\w+)\b/g,
			(match, func, args, simple) => {
				if (func === 'defined') {
					const argList = args
						.split(',')
						.map((a: string) => a.trim());
					return argList[0]
						? (macrosResolvers.get(argList[0])?.resolver as string)
						: argList;
				} else if (
					func &&
					typeof macrosResolvers.get(func)?.resolver === 'function'
				) {
					const argList = splitArgsRespectingParens(args)
						.map((a: string) => a.trim())
						.map((a: string) =>
							a === '__COUNTER__' ? (counter++).toString() : a,
						)
						.map((a: string) => expandMacros(a, macrosResolvers));
					return (
						macrosResolvers.get(func)?.resolver as (
							...args: string[]
						) => string
					)(...argList);
				} else if (
					simple &&
					typeof macrosResolvers.get(simple)?.resolver === 'string'
				) {
					return macrosResolvers.get(simple)?.resolver as string;
				}
				return match;
			},
		);
	} while (expandedCode !== prevCode);
	return expandedCode;
};

export function sanitizeCExpression(expr: string) {
	return expr
		.replace(/'(.)'/g, (_, char: string) => char.charCodeAt(0).toString())
		.replace(/(0x[a-f\d]+|\d+)[ul]*/gi, '$1');
}

export function evalExp(str: string) {
	try {
		return (0, eval)(sanitizeCExpression(str));
	} catch {}
	return str;
}

export const pathToFileURI = (path: string) => {
	return url.pathToFileURL(path).toString();
};

export const fileURIToFsPath = (fileUrl: string) => {
	return normalizePath(url.fileURLToPath(fileUrl));
};

export const isSubPath = (parent: string, child: string): boolean => {
	const rel = relative(parent, child);
	return !!rel && !rel.startsWith('..') && !isAbsolute(rel);
};

export const isPathEqual = (
	pathA: string | undefined,
	pathB: string | undefined,
) => {
	if (!pathA || !pathB) return false;

	return pathA === pathB;
};

export const normalizePath = (p: string) =>
	normalize(process.platform === 'win32' ? p.toLowerCase() : p);

export const generateContextId = (ctx: ResolvedContext) => {
	return createHash('sha256')
		.update(
			[
				normalizePath(ctx.dtsFile),
				...ctx.includePaths.map(normalizePath),
				...ctx.overlays.map(normalizePath),
				ctx.bindingType,
				...ctx.zephyrBindings.map(normalizePath),
				...ctx.deviceOrgBindingsMetaSchema.map(normalizePath),
				...ctx.deviceOrgTreeBindings.map(normalizePath),
				`showFormattingErrorAsDiagnostics-${ctx.showFormattingErrorAsDiagnostics}`,
				`disableFileWatchers-${ctx.disableFileWatchers}`,
			].join(':'),
		)
		.digest('hex');
};

export const syntaxIssueToMessage = (issue: SyntaxIssue) => {
	switch (issue) {
		case SyntaxIssue.VALUE:
			return 'Expected value';
		case SyntaxIssue.END_STATEMENT:
			return "Expected ';'";
		case SyntaxIssue.CURLY_OPEN:
			return "Expected '{'";
		case SyntaxIssue.CURLY_CLOSE:
			return "Expected '}'";
		case SyntaxIssue.OPEN_SQUARE:
			return "Expected '['";
		case SyntaxIssue.SQUARE_CLOSE:
			return "Expected ']'";
		case SyntaxIssue.GT_SYM:
			return "Expected '>'";
		case SyntaxIssue.LT_SYM:
			return "Expected '<'";
		case SyntaxIssue.DOUBLE_QUOTE:
			return "Expected '\"'";
		case SyntaxIssue.SINGLE_QUOTE:
			return 'Expected "\'"\\';
		case SyntaxIssue.LABEL_ASSIGN_MISSING_COLON:
			return "Missing ':'";
		case SyntaxIssue.MISSING_FORWARD_SLASH_END:
			return "Missing '/'";
		case SyntaxIssue.MISSING_ROUND_CLOSE:
			return 'Expected ")"';
		case SyntaxIssue.MISSING_COMMA:
			return 'Missing ","';
		case SyntaxIssue.PROPERTY_NAME:
			return 'Expected property name';
		case SyntaxIssue.NODE_NAME:
			return 'Expected node name';
		case SyntaxIssue.NAME_NODE_NAME_START:
			return 'Node name shall start with a lower or upper case character';
		case SyntaxIssue.NODE_ADDRESS_HEX_START:
			return 'Node unit address should not start with 0x';
		case SyntaxIssue.NODE_ADDRESS_ENDS_ULL:
			return 'Node unit address should not end with with ULL';
		case SyntaxIssue.NODE_ADDRESS:
			return 'Expected node address';
		case SyntaxIssue.NODE_PATH:
			return 'Expected node path';
		case SyntaxIssue.NODE_PATH_REF:
			return 'Expected node path reference';
		case SyntaxIssue.NODE_REF:
			return 'Expected node reference';
		case SyntaxIssue.ROOT_NODE_NAME:
			return 'Expected root node name';
		case SyntaxIssue.BYTESTRING:
			return 'Expected bytestring';
		case SyntaxIssue.BYTESTRING_EVEN:
			return 'Expected two digits for each byte in bytestring';
		case SyntaxIssue.BYTESTRING_HEX:
			return 'Hex values are not allowed';
		case SyntaxIssue.LABEL_NAME:
			return 'Expected label name';
		case SyntaxIssue.FORWARD_SLASH_START_PATH:
			return "Expected '/' at the start of a node path";
		case SyntaxIssue.NO_STATEMENT:
			return "Found ';' without a statement";
		case SyntaxIssue.DELETE_INCOMPLETE:
			return 'Did you mean /delete-node/ or /delete-property/?';
		case SyntaxIssue.DELETE_NODE_INCOMPLETE:
			return 'Did you mean /delete-node/?';
		case SyntaxIssue.DELETE_PROPERTY_INCOMPLETE:
			return 'Did you mean /delete-property/?';
		case SyntaxIssue.UNKNOWN:
			return 'Unknown syntax';
		case SyntaxIssue.EXPECTED_EXPRESSION:
			return 'Expected expression';
		case SyntaxIssue.EXPECTED_IDENTIFIER:
			return 'Expected macro identifier';
		case SyntaxIssue.EXPECTED_IDENTIFIER_FUNCTION_LIKE:
			return 'Expected macro identifier or function like macro';
		case SyntaxIssue.WHITE_SPACE:
			return 'White space is not allowed';
		case SyntaxIssue.PROPERTY_MUST_BE_IN_NODE:
			return 'Properties can only be defined in a node';
		case SyntaxIssue.NODE_NAME_IN_ROOT:
			return 'Node name syntax can only be used inside a node definition.';
		case SyntaxIssue.PROPERTY_DELETE_MUST_BE_IN_NODE:
			return 'Properties can only be deleted inside a node';
		case SyntaxIssue.UNABLE_TO_RESOLVE_INCLUDE:
			return 'Unable to resolve include';
		case SyntaxIssue.UNKNOWN_NODE_ADDRESS_SYNTAX:
			return 'Unknown Node Address syntax';
		case SyntaxIssue.EXPECTED_START_ADDRESS:
			return 'Expected start address';
		case SyntaxIssue.EXPECTED_END_ADDRESS:
			return 'Expected end address';
		case SyntaxIssue.EXPECTED_BITS_SIZE:
		case SyntaxIssue.INVALID_BITS_SIZE:
			return 'Expected 8|16|32|64';
		case SyntaxIssue.UNKNOWN_MACRO:
			return 'Unknown macro name';
		case SyntaxIssue.EXPECTED_FUNCTION_LIKE:
			return 'Expected function like macro';
		case SyntaxIssue.MACRO_EXPECTS_LESS_PARAMS:
			return 'Macro expects less arguments';
		case SyntaxIssue.MACRO_EXPECTS_MORE_PARAMS:
			return 'Macro expects more arguments';
		case SyntaxIssue.MISSING_ENDIF:
			return 'Missing #ENDIF';
		case SyntaxIssue.UNUSED_BLOCK:
			return 'Block Unused';
		case SyntaxIssue.BITS_NON_OFFICIAL_SYNTAX:
			return 'This syntax is not officially part of the DTS V0.4 standard';
	}
};

export const contextIssuesToMessage = (issue: Issue<ContextIssues>) => {
	return issue.issues
		.map((_issue) => {
			switch (_issue) {
				case ContextIssues.DUPLICATE_PROPERTY_NAME:
					return `Property "${issue.templateStrings[0]}" is replaced by a later definition`;
				case ContextIssues.PROPERTY_DOES_NOT_EXIST:
					return 'Cannot delete a property before it has been defined';
				case ContextIssues.DUPLICATE_NODE_NAME:
					return 'Node name already defined';
				case ContextIssues.NODE_DOES_NOT_EXIST:
					return 'Cannot delete a node before it has been defined';
				case ContextIssues.UNABLE_TO_RESOLVE_CHILD_NODE:
					return `No node with that reference "${issue.templateStrings[0]}" has been defined`;
				case ContextIssues.UNABLE_TO_RESOLVE_NODE_PATH:
					return `No node with name "${issue.templateStrings[0]}" could be found in "/${issue.templateStrings[1]}".`;
				case ContextIssues.LABEL_ALREADY_IN_USE:
					return `Label name "${issue.templateStrings[0]}" already defined`;
				case ContextIssues.DELETE_PROPERTY:
					return `Property "${issue.templateStrings[0]}" was deleted`;
				case ContextIssues.DELETE_NODE:
					return `Node "${issue.templateStrings[0]}" was deleted`;
				case ContextIssues.MISSING_NODE:
					return `The following node "${issue.templateStrings[1]}" shall be present in "${issue.templateStrings[0]}" node.`;
				case ContextIssues.ADDRESS_RANGE_COLLIDES:
					return `The following node "${issue.templateStrings[0]}" address range collides with another node. Address start: "${issue.templateStrings[1]}", end: "${issue.templateStrings[2]}".`;
				case ContextIssues.INCLUDE_ALREADY_INCLUDED:
					return `The following file "${issue.templateStrings[0]}" has already been included in ${issue.templateStrings[1]}.`;
				case ContextIssues.LINUX_KERNEL_NAME:
					return `Name does not follow the Linux kernel coding style. https://docs.kernel.org/devicetree/bindings/dts-coding-style.html#naming-and-valid-characters`;
				case ContextIssues.LINUX_KERNEL_LABEL:
					return `Label does not follow the Linux kernel coding style. https://docs.kernel.org/devicetree/bindings/dts-coding-style.html#naming-and-valid-characters`;
			}
		})
		.join(' or ');
};

export const contextIssuesToLinkedMessage = (
	issue: ContextIssues,
	templateStrings: string[],
) => {
	switch (issue) {
		case ContextIssues.DUPLICATE_PROPERTY_NAME:
			return 'Property name already defined.';
		case ContextIssues.DUPLICATE_NODE_NAME:
			return 'Defined here';
		case ContextIssues.LABEL_ALREADY_IN_USE:
			return 'Defined here';
		case ContextIssues.DELETE_NODE:
		case ContextIssues.DELETE_PROPERTY:
			return 'Deleted here';
		case ContextIssues.MISSING_NODE:
			return 'Node';
		case ContextIssues.ADDRESS_RANGE_COLLIDES:
			return `Node "${templateStrings[0]}". Address start: "${templateStrings[1]}", end: "${templateStrings[2]}".`;
		case ContextIssues.INCLUDE_ALREADY_INCLUDED:
			return `Include`;
		default:
			return 'TODO';
	}
};

export const standardTypeIssueIssuesToMessage = (
	issue: Issue<StandardTypeIssue>,
) => {
	return issue.issues
		.map((_issue) => {
			switch (_issue) {
				case StandardTypeIssue.EXPECTED_ENUM:
					return `Only these value are allowed ${issue.templateStrings[0]}`;
				case StandardTypeIssue.EXPECTED_EMPTY:
					return `INTRO should be empty`;
				case StandardTypeIssue.EXPECTED_ONE:
					return `INTRO can only be assigned one value`;
				case StandardTypeIssue.EXPECTED_U32:
					return `INTRO should be assigned a U32`;
				case StandardTypeIssue.EXPECTED_U64:
					return `INTRO should be assigned a U64`;
				case StandardTypeIssue.EXPECTED_PROP_ENCODED_ARRAY:
					return `INTRO should be assigned a 'property encoded array'`;
				case StandardTypeIssue.EXPECTED_STRING:
					return `INTRO should be assigned a string`;
				case StandardTypeIssue.EXPECTED_STRINGLIST:
					return `INTRO should be assigned a string list`;
				case StandardTypeIssue.EXPECTED_COMPOSITE_LENGTH:
					return `INTRO expects ${issue.templateStrings[1]} values`;
				case StandardTypeIssue.REQUIRED:
					return `INTRO is required`;
				case StandardTypeIssue.OMITTED:
					return `INTRO should be omitted`;
				case StandardTypeIssue.PROPERTY_NOT_ALLOWED:
					return `INTRO name is not permitted under this node`;
				case StandardTypeIssue.PROPERTY_NOT_IN_BINDING:
					return `INTRO name is not defined in the type binding for this node`;
				case StandardTypeIssue.MISMATCH_NODE_ADDRESS_REF_ADDRESS_VALUE:
					return `INTRO address value must match node address`;
				case StandardTypeIssue.EXPECTED_DEVICE_TYPE_CPU:
					return `INTRO should be 'cpu'`;
				case StandardTypeIssue.EXPECTED_DEVICE_TYPE_MEMORY:
					return `INTRO should be 'memory'`;
				case StandardTypeIssue.DEPRECATED:
					return `INTRO is deprecated and should not be used'`;
				case StandardTypeIssue.IGNORED:
					return `INTRO ${issue.templateStrings[1]}'`;
				case StandardTypeIssue.EXPECTED_UNIQUE_PHANDLE:
					return `INTRO value must be unique in the entire Devicetree`;
				case StandardTypeIssue.CELL_MISS_MATCH:
					return `INTRO should have format ${issue.templateStrings[1]}`;
				case StandardTypeIssue.PROPERTY_REQUIRES_OTHER_PROPERTY_IN_NODE:
					return `INTRO requires property "${issue.templateStrings[1]}" in node path "${issue.templateStrings[2]}"`;
				case StandardTypeIssue.INTERRUPTS_PARENT_NODE_NOT_FOUND:
					return `Unable to resolve interrupt parent node`;
				case StandardTypeIssue.MAP_ENTRY_INCOMPLETE:
					return `INTRO should have format ${issue.templateStrings[1]}`;
				case StandardTypeIssue.NODE_DISABLED:
					return 'Node is disabled';
				case StandardTypeIssue.UNABLE_TO_RESOLVE_PHANDLE:
					return `Unable to resolve handle`;
				case StandardTypeIssue.UNABLE_TO_RESOLVE_PATH:
					return `Unable to find "${issue.templateStrings[0]}" in ${issue.templateStrings[1]}`;
				case StandardTypeIssue.EXPECTED_VALUE:
					return issue.templateStrings[0];
				case StandardTypeIssue.DEVICETREE_ORG_BINDINGS:
					return issue.templateStrings[0];
				case StandardTypeIssue.NODE_LOCATION:
					return issue.templateStrings[0];
				case StandardTypeIssue.INVALID_VALUE:
					return issue.templateStrings[0];
				case StandardTypeIssue.UNABLE_TO_FIND_MAPPING:
					return `Unable to find mapping range for address`;
				case StandardTypeIssue.EXCEEDS_MAPPING_ADDRESS:
					return `INTRO exceeds address space available for this mapping. The range ends at ${issue.templateStrings[2]}, the node ends at ${issue.templateStrings[1]}`;
				case StandardTypeIssue.DUPLICATE_MAP_ENTRY:
					return `Map entry overlaps with others entries`;
				case StandardTypeIssue.NO_NEXUS_MAP_MATCH:
					return `Unable to match to a nexus map entry`;
				case StandardTypeIssue.MISSING_BINDING_FILE:
					return `Unknown node type "${issue.templateStrings[0]}"`;
				case StandardTypeIssue.MISSING_VALUE_NAME:
					return `Missing name for "${issue.templateStrings[0]}" index ${issue.templateStrings[1]}"`;
				case StandardTypeIssue.EXPECTED_NODE_ADDRESS:
					return `Node address is missing`;
				case StandardTypeIssue.BINDING_ON_BUS_NODE:
					return `Binding must be used on bus type${issue.templateStrings.length ? 's' : ''}: ${issue.templateStrings.join(' or ')}`;
				case StandardTypeIssue.EMPTY_RANGE_MISMATCH_ADDRESS_SIZE_CELLS:
					return `Empty ranges property should only be used when #address-cells is identical to parent node #address-cells`;
				case StandardTypeIssue.SPIN_TABLE_ENABLE_METHOD:
					return `The value should be one of the following: "spin-table" or "[vendor],[method]"`;
				case StandardTypeIssue.VENDOR_METHOD_FORMAT:
					return `The value should match "[vendor],[method]"`;
				case StandardTypeIssue.MIN_VALUE:
					return `Value must not be be less than ${issue.templateStrings[0]}`;
				case StandardTypeIssue.MAX_VALUE:
					return `Value must not be greater than ${issue.templateStrings[0]}`;
				case StandardTypeIssue.MAX_LENGTH:
					return `Assignment exceeds max-len of ${issue.templateStrings[1]} for property "${issue.templateStrings[0]}"`;
				case StandardTypeIssue.MIN_LENGTH:
					return `INTRO has missing values. It must have a minimum of ${issue.templateStrings[1]} ${issue.templateStrings[1] === '1' ? 'entry' : 'entries'}`;
				case StandardTypeIssue.TARGET_ON_BUS:
					return `INTRO phandle must be on bus "${issue.templateStrings[1]}".`;
				case StandardTypeIssue.TARGET_COMPATIBLE:
					return `INTRO phandle must point to a node implementing one of the following compatibles: [${issue.templateStrings[1]}].`;
			}
		})
		.join(' or ')
		.replace('INTRO', `Property "${issue.templateStrings[0]}"`)
		.replaceAll('INTRO ', '');
};

export const standardTypeToLinkedMessage = (issue: StandardTypeIssue) => {
	switch (issue) {
		case StandardTypeIssue.PROPERTY_REQUIRES_OTHER_PROPERTY_IN_NODE:
		case StandardTypeIssue.REQUIRED:
			return `Node`;
		case StandardTypeIssue.IGNORED:
			return 'Ignored reason';
		case StandardTypeIssue.EXPECTED_UNIQUE_PHANDLE:
			return 'Conflicting properties';
		case StandardTypeIssue.EXPECTED_ONE:
			return 'Additional value';
		case StandardTypeIssue.NODE_DISABLED:
			return 'Disabled by';
		case StandardTypeIssue.EXCEEDS_MAPPING_ADDRESS:
			return 'Mapping range';
		case StandardTypeIssue.DUPLICATE_MAP_ENTRY:
			return `Map entry`;
		case StandardTypeIssue.NO_NEXUS_MAP_MATCH:
			return `Nexus map entries`;
		case StandardTypeIssue.MISSING_VALUE_NAME:
			return `Names property`;
		case StandardTypeIssue.UNABLE_TO_FIND_MAPPING:
			return `Range property`;
		default:
			return `TODO`;
	}
};

export const formattingIssuesToMessage = (issue: Issue<FormattingIssues>) => {
	return issue.issues
		.map((i) => {
			switch (i) {
				case FormattingIssues.MISSING_EOF_NEW_LINE:
					return `Add end of line to end of file`;
				case FormattingIssues.INCORRECT_WHITE_SPACE:
					return `${issue.codeActionTitle}. Expecting ${issue.templateStrings[0]}.`;
				case FormattingIssues.MISSING_NEW_LINE:
					return `Move to a new line`;
				case FormattingIssues.TRIALING_EOF_NEW_LINES:
					return `Remove trailing whitespace at the end of file.`;
				case FormattingIssues.TRIALING_WHITE_SPACE:
					return `Remove trailing whitespace at the end of the line.`;
				case FormattingIssues.WRONG_INDENTATION:
					return `Fix indentation. ${issue.templateStrings.at(0)?.length === 0 ? 'No indentation expected' : `Expecting ${issue.templateStrings[0]}`}`;
				case FormattingIssues.MOVE_NEXT_TO:
					return `Move token "${issue.templateStrings[0]}" next to expression`;
				case FormattingIssues.REMOVE_EXPRESSION_BRACKETS:
					return `Remove (...) enclosure. This expression should only be enclosed in the #define of the macro`;
				case FormattingIssues.LONG_LINE_WRAP:
					return `Line is too long. ${issue.codeActionTitle}`;
				case FormattingIssues.HEX_TO_LOWER_CASE:
					return `Hex values must be lowercase. ${issue.codeActionTitle}`;
				case FormattingIssues.NODE_NAME_IS_HEX:
					return `Node address is already a hex value. Remove '0x'.`;
				case FormattingIssues.NODE_NAME_NO_ULL:
					return `Node address size is determined by '@size-cells', Remove 'ull'.`;
				case FormattingIssues.REMOVE_MACRO_MULTILINE:
					return `'\\' is not necessary. ${issue.codeActionTitle}`;
				case FormattingIssues.EMPTY_NODE_IMPL:
					return `Node does not contribute anything. ${issue.codeActionTitle}`;
				case FormattingIssues.DUPLICATE_PROPERTY:
					return `Property is redefined in same closure. ${issue.codeActionTitle}`;
				case FormattingIssues.PROPERTY_NODE_SORTING:
					return `${issue.codeActionTitle}`;
			}
		})
		.join(' or ');
};

export const formattingToLinkedMessage = (issue: FormattingIssues) => {
	switch (issue) {
		default:
			return `TODO`;
	}
};

export const minWords = (a: number[], b: number[]): number[] => {
	return compareWords(a, b) <= 0 ? a : b;
};

export const maxWords = (a: number[], b: number[]): number[] => {
	return compareWords(a, b) >= 0 ? a : b;
};

export const compareWords = (a: number[], b: number[]): number => {
	const n = Math.max(a.length, b.length);
	for (let i = 0; i < n; i++) {
		const ai = a[a.length - n + i] ?? 0;
		const bi = b[b.length - n + i] ?? 0;
		if (ai < bi) return -1;
		if (ai > bi) return 1;
	}
	return 0;
};

export const addWords = (a: number[], b: number[]): number[] => {
	const n = Math.max(a.length, b.length);
	const result: number[] = new Array(n).fill(0);
	let carry = 0;
	for (let i = 0; i < n; i++) {
		const ai = a[a.length - 1 - i] ?? 0;
		const bi = b[b.length - 1 - i] ?? 0;
		const sum = ai + bi + carry;
		result[n - 1 - i] = sum >>> 0;
		carry = sum > 0xffffffff ? 1 : 0;
	}
	if (carry) {
		result.unshift(1);
	}
	return result;
};

export const subtractWords = (a: number[], b: number[]): number[] => {
	const n = Math.max(a.length, b.length);
	const result: number[] = new Array(n).fill(0);
	let borrow = 0;
	for (let i = 0; i < n; i++) {
		let ai = a[a.length - 1 - i] ?? 0;
		const bi = b[b.length - 1 - i] ?? 0;
		ai -= borrow;
		if (ai < bi) {
			ai += 0x100000000;
			borrow = 1;
		} else {
			borrow = 0;
		}
		result[n - 1 - i] = (ai - bi) >>> 0;
	}
	while (result.length > 1 && result[0] === 0) result.shift();
	return result;
};

export const addOffset = (base: number[], offset: number[]): number[] => {
	return addWords(base, offset);
};

type MappedAddress = {
	start: number[];
	end: number[];
	range: Range;
	fsPath: string;
};

export const findMappedAddress = (
	mappings: RangeMapping[],
	address: number[],
): MappedAddress[] => {
	const matches: MappedAddress[] = [];
	for (const mapping of mappings) {
		const childStart = mapping.childAddress;
		const size = mapping.length;
		const childEnd = addWords(childStart, size);

		if (
			compareWords(address, childStart) >= 0 &&
			compareWords(address, childEnd) < 0
		) {
			const offset = subtractWords(address, childStart);
			const parentStart = mapping.parentAddress;
			const mappedStart = addOffset(parentStart, offset);
			const mappedEnd = addWords(parentStart, size);

			matches.push({
				start: mappedStart,
				end: mappedEnd,
				range: toRangeWithTokenIndex(
					mapping.rangeTokens.start,
					mapping.rangeTokens.end,
				),
				fsPath: mapping.rangeTokens.start.fsPath,
			});
		}
	}

	return matches;
};

type OverlappingMapping = {
	mappingA: RangeMapping;
	mappingB: RangeMapping;
	overlapOn: 'child' | 'parent' | 'child and parent';
};

export const findUniqueMappingOverlaps = (
	mappings: RangeMapping[],
): OverlappingMapping[] => {
	const overlaps: OverlappingMapping[] = [];

	for (let i = 0; i < mappings.length; i++) {
		for (let j = i + 1; j < mappings.length; j++) {
			const a = mappings[i];
			const b = mappings[j];

			const aChildStart = a.childAddress;
			const aChildEnd = addWords(aChildStart, a.length);

			const bChildStart = b.childAddress;
			const bChildEnd = addWords(bChildStart, b.length);

			const aParentStart = a.parentAddress;
			const aParentEnd = addWords(aParentStart, a.length);

			const bParentStart = b.parentAddress;
			const bParentEnd = addWords(bParentStart, b.length);

			const childOverlap =
				compareWords(aChildStart, bChildEnd) < 0 &&
				compareWords(bChildStart, aChildEnd) < 0;

			const parentOverlap =
				compareWords(aParentStart, bParentEnd) < 0 &&
				compareWords(bParentStart, aParentEnd) < 0;

			if (childOverlap || parentOverlap) {
				overlaps.push({
					mappingA: a,
					mappingB: b,
					overlapOn:
						childOverlap && parentOverlap
							? 'child and parent'
							: childOverlap
								? 'child'
								: 'parent',
				});
			}
		}
	}

	return overlaps;
};

export function isNestedArray<T>(input: T[] | T[][]): input is T[][] {
	return Array.isArray(input) && Array.isArray(input[0]);
}

export function getCMacroCall(
	ast: ASTBase | undefined,
): CMacroCall | undefined {
	if (!ast || ast instanceof CMacroCall) {
		return ast;
	}
	return getCMacroCall(ast.parentNode);
}

export function applyFileDiagnosticEdits(
	document: TextDocument,
	formattingIssues: FileDiagnostic[],
): string {
	const edits = formattingIssues
		.filter((i) => !i.raw.virtual)
		.flatMap((i) => i.raw.edit)
		.filter((e) => !!e);

	return applyEdits(document, edits);
}

export function applyEdits(document: TextDocument, edits: TextEdit[]): string {
	const text = document.getText();

	// Enhanced sorting logic:
	const sorted = edits.slice().sort((a, b) => {
		const aStart = document.offsetAt(a.range.start);
		const bStart = document.offsetAt(b.range.start);

		if (aStart !== bStart) {
			return bStart - aStart; // reverse order
		}

		// If same start offset, sort by end offset descending (longer edits first)
		const aEnd = document.offsetAt(a.range.end);
		const bEnd = document.offsetAt(b.range.end);
		if (aEnd !== bEnd) {
			return bEnd - aEnd;
		}

		// Optionally: insertions before deletions (if newText is empty or not)
		const aIsInsertion = aStart === aEnd && a.newText.length > 0;
		const bIsInsertion = bStart === bEnd && b.newText.length > 0;
		if (aIsInsertion !== bIsInsertion) {
			return aIsInsertion ? 1 : -1; // insertions later
		}

		return 0; // stable
	});

	let result = text;
	for (const edit of sorted) {
		const start = document.offsetAt(edit.range.start);
		const end = document.offsetAt(edit.range.end);
		result = result.slice(0, start) + edit.newText + result.slice(end);
	}

	return result;
}

function comparePosition(a: Position, b: Position): number {
	if (a.line < b.line) return -1;
	if (a.line > b.line) return 1;
	if (a.character < b.character) return -1;
	if (a.character > b.character) return 1;
	return 0;
}

export function rangesOverlap(r1: Range, r2: Range): boolean {
	return (
		comparePosition(r1.end, r2.start) > 0 &&
		comparePosition(r1.start, r2.end) < 0
	);
}

export const linkAstToComments = (
	astItem: DtcBaseNode | DtcProperty | Include,
	comments: (CommentBlock | Comment)[],
) => {
	const after = linkAstAfterComment(astItem, comments);
	const before = linkAstBeforeComment(astItem, comments);

	if (after) {
		astItem.topComment = after;
	}
	if (before) {
		astItem.endComment = before;
	}
};

const linkAstAfterComment = <T extends ASTBase>(
	astItem: T,
	comments: (CommentBlock | Comment)[],
): CommentBlock | Comment | undefined => {
	const linkedComment = comments.find(
		(c) =>
			!c.disabled &&
			c.lastToken === astItem.firstToken.prevToken &&
			(c.lastToken.pos.line === astItem.firstToken.pos.line ||
				c.lastToken.pos.line + 1 === astItem.firstToken.pos.line),
	);

	if (!linkedComment || linkedComment.astBeforeComment) {
		return;
	}

	linkedComment.astAfterComment = astItem;

	const result = linkAstAfterComment(linkedComment, comments);

	if (result) {
		result.astAfterComment = astItem;
		linkedComment.astAfterComment = undefined;
	}

	return result ?? linkedComment;
};

const linkAstBeforeComment = <T extends ASTBase>(
	astItem: T,
	comments: (CommentBlock | Comment)[],
): CommentBlock | Comment | undefined => {
	const linkedComment = comments.find(
		(c) =>
			!c.disabled &&
			c.firstToken.prevToken === astItem.lastToken &&
			c.firstToken.pos.line === astItem.lastToken.pos.line,
	);

	if (!linkedComment) {
		return;
	}

	linkedComment.astBeforeComment = astItem;

	const result = linkAstBeforeComment(linkedComment, comments);

	if (result) {
		result.astBeforeComment = astItem;
		linkedComment.astBeforeComment = undefined;
	}

	return result ?? linkedComment;
};

export const coreSyntaxIssuesFilter = (
	issue: Issue<IssueTypes>,
	filePath: string,
	fullDiagnostics: boolean,
) => {
	const syntaxIssuesToIgnore = [
		SyntaxIssue.UNKNOWN_MACRO,
		SyntaxIssue.MACRO_EXPECTS_LESS_PARAMS,
		SyntaxIssue.MACRO_EXPECTS_MORE_PARAMS,
		SyntaxIssue.UNABLE_TO_RESOLVE_INCLUDE,
	];

	if (!fullDiagnostics) {
		syntaxIssuesToIgnore.push(
			SyntaxIssue.UNKNOWN_NODE_ADDRESS_SYNTAX,
			SyntaxIssue.PROPERTY_MUST_BE_IN_NODE,
			SyntaxIssue.NODE_NAME_IN_ROOT,
			SyntaxIssue.NODE_ADDRESS,
			SyntaxIssue.NAME_NODE_NAME_START,
		);
	}
	return (
		issue.severity === DiagnosticSeverity.Error &&
		isPathEqual(issue.fsPath, filePath) &&
		!syntaxIssuesToIgnore.some((i) => issue.issues.includes(i))
	);
};

export function startsWithLetter(value: string | undefined): boolean {
	const first = value?.charAt(0);
	return (
		!!first &&
		((first >= 'A' && first <= 'Z') || (first >= 'a' && first <= 'z'))
	);
}

export const getClosestAstNode = (ast?: ASTBase): DtcBaseNode | undefined => {
	if (!ast) {
		return;
	}
	return ast instanceof DtcBaseNode
		? ast
		: getClosestAstNode(ast?.parentNode);
};

export const countAncestors = (
	fsPath: string,
	node?: DtcBaseNode,
	count = 0,
): number => {
	if (!node || !node.parentNode?.fsPath) return count;

	const closeAst = getClosestAstNode(node.parentNode);
	return countAncestors(fsPath, closeAst, count + 1);
};

// avoid using Array.splice to avoid stack overflow on large arrays
export function safeSplice<T>(
	array: T[],
	startIndex: number,
	endIndex: number,
	insertArray: T[],
): T[] {
	const removeCount = endIndex - startIndex;
	const insertCount = insertArray.length;

	const newLength = array.length - removeCount + insertCount;
	const result = new Array(newLength);

	let i = 0;

	for (let j = 0; j < startIndex; j++, i++) {
		result[i] = array[j];
	}

	for (let j = 0; j < insertCount; j++, i++) {
		result[i] = insertArray[j];
	}

	for (let j = endIndex; j < array.length; j++, i++) {
		result[i] = array[j];
	}

	return result;
}

export function escapeMarkdown(text?: string): string {
	if (!text) return '';

	return (
		text
			// HTML first
			.replace(/&/g, '&amp;')
			.replace(/</g, '&lt;')
			.replace(/>/g, '&gt;')
	);
}

export function generateAddMissingPropEdit(
	node: Node,
	astNode: DtcBaseNode,
	propertyName: string,
	propertyType: TypeConfig,
	runtime: Runtime,
) {
	const token = astNode.closeScope?.prevToken ?? astNode.lastToken.prevToken;

	if (!token) {
		return;
	}

	let assignText = '';

	switch (propertyType.types[0]) {
		case 'U32':
		case 'U64':
		case 'PROP_ENCODED_ARRAY':
			assignText = ` = <${propertyName === 'reg' && node.address ? node.address.map((m) => `0x${m.toString(16)}`).join(' ') : ''}>`;
			break;
		case 'STRING':
		case 'STRINGLIST':
			assignText = ' = ""';
			break;
		case 'BYTESTRING':
			assignText = ' = []';
			break;
	}

	return TextEdit.insert(
		Position.create(token.pos.line, token.pos.col + 1),
		`\n${''.padEnd(
			countAncestors(token.fsPath, astNode),
			runtime.context.formattingOptions.insertSpaces
				? ' '.repeat(runtime.context.formattingOptions.tabSize)
				: '\t',
		)}${propertyName}${assignText};`,
	);
}

export const isDtsFile = (path: string) =>
	['.dts', '.dtsi', '.dtso', '.overlay', '.keymap'].some((ext) =>
		path.endsWith(ext),
	);

/**
 * Whether a document is C or C++ source, including headers. The language id
 * reported by the client takes precedence over the file extension.
 */
export const isCFile = (path: string, languageId?: string) =>
	languageId === 'c' ||
	languageId === 'cpp' ||
	['.c', '.cc', '.cpp', '.cxx', '.h', '.hh', '.hpp', '.hxx'].some((ext) =>
		path.endsWith(ext),
	);

export const stringLevelToDiagnosticSeverity = (
	level: 'info' | 'error' | 'warn',
): DiagnosticSeverity => {
	switch (level) {
		case 'info':
			return DiagnosticSeverity.Information;
		case 'error':
			return DiagnosticSeverity.Error;
		case 'warn':
		default:
			return DiagnosticSeverity.Warning;
	}
};
