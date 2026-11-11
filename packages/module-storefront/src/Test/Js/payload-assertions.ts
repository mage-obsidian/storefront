// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { babelParse, parse as parseSfc } from "vue/compiler-sfc";

export interface PayloadAssertion {
    line: number;
    call: string;
    type: string;
}

interface Node {
    type: string;
    start?: number | null;
    end?: number | null;
    loc?: { start: { line: number } } | null;
    [key: string]: unknown;
}

interface Script {
    content: string;
    firstLine: number;
}

const ASSERTIONS = new Set(["TSAsExpression", "TSTypeAssertion"]);

const LOOSE_TYPES = new Set(["TSUnknownKeyword"]);

const isNode = (value: unknown): value is Node =>
    typeof value === "object" && value !== null && typeof (value as Node).type === "string";

const isLoose = (annotation: unknown): boolean =>
    isNode(annotation) &&
    (LOOSE_TYPES.has(annotation.type) ||
        (annotation.type === "TSTypeReference" &&
            isNode(annotation.typeName) &&
            annotation.typeName.name === "const"));

function* nodesIn(value: unknown): Generator<Node> {
    if (Array.isArray(value)) {
        for (const item of value) {
            yield* nodesIn(item);
        }
        return;
    }
    if (!isNode(value)) {
        return;
    }
    yield value;
    for (const [key, child] of Object.entries(value)) {
        if (key !== "loc" && key !== "extra") {
            yield* nodesIn(child);
        }
    }
}

function payloadCall(node: Node): string | null {
    const callee = node.callee;
    if (!isNode(callee) || callee.computed || !isNode(callee.property)) {
        return null;
    }
    const method = callee.property.name;
    if (method === "parse" && isNode(callee.object) && callee.object.name === "JSON") {
        return "JSON.parse(…)";
    }
    if (method === "json" && Array.isArray(node.arguments) && node.arguments.length === 0) {
        return ".json()";
    }
    if (method === "section") {
        return ".section(…)";
    }
    return method === "catch" ? payloadSource(callee.object) : null;
}

function payloadSource(node: unknown): string | null {
    if (!isNode(node)) {
        return null;
    }
    switch (node.type) {
        case "AwaitExpression":
            return payloadSource(node.argument);
        case "TSNonNullExpression":
        case "ParenthesizedExpression":
            return payloadSource(node.expression);
        case "MemberExpression":
        case "OptionalMemberExpression":
            return payloadSource(node.object);
        case "LogicalExpression":
            return payloadSource(node.left) ?? payloadSource(node.right);
        case "CallExpression":
        case "OptionalCallExpression":
            return payloadCall(node);
        default:
            return ASSERTIONS.has(node.type) && isLoose(node.typeAnnotation)
                ? payloadSource(node.expression)
                : null;
    }
}

function scriptsOf(source: string, filename: string): Script[] {
    if (!filename.endsWith(".vue")) {
        return [{ content: source, firstLine: 1 }];
    }
    const { descriptor } = parseSfc(source, { filename });
    return [descriptor.script, descriptor.scriptSetup]
        .filter((block) => block !== null && block.lang === "ts")
        .map((block) => ({ content: block!.content, firstLine: block!.loc.start.line }));
}

function assertionsIn(script: Script, filename: string): PayloadAssertion[] {
    let program: unknown;
    try {
        program = babelParse(script.content, { sourceType: "module", plugins: ["typescript"] });
    } catch (error) {
        throw new Error(`${filename}: ${(error as Error).message}`);
    }
    return Array.from(nodesIn(program)).flatMap((node) => {
        if (!ASSERTIONS.has(node.type) || isLoose(node.typeAnnotation)) {
            return [];
        }
        const call = payloadSource(node.expression);
        const annotation = node.typeAnnotation;
        if (call === null || !isNode(annotation)) {
            return [];
        }
        return [
            {
                line: (node.loc?.start.line ?? 1) + script.firstLine - 1,
                call,
                type: script.content.slice(annotation.start ?? 0, annotation.end ?? 0),
            },
        ];
    });
}

export function findPayloadAssertions(source: string, filename: string): PayloadAssertion[] {
    return scriptsOf(source, filename).flatMap((script) => assertionsIn(script, filename));
}
