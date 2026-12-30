---
name: tiger-style
description: TigerBeetle Tiger Style rules for readable and safe code. Use when you write, change, refactor, review, clean up, or simplify code, or when someone says code is hard to read. Includes control flow, assertions, function shape, naming, tests, variable scope, and error paths.
---

# Tiger Style

These are the portable rules from TigerBeetle's TIGER_STYLE.md. The Zig rules, the memory rules, the performance rules, and some other rules are removed. The examples use TypeScript because most code of this project is TypeScript. The rules apply to all languages.

Source: https://github.com/tigerbeetle/tigerbeetle/blob/main/docs/TIGER_STYLE.md (read in full on 2026-08-27). This file is a copy of the skill of the maintainer, made on 2026-12-30.

The command `pnpm limits` measures complexity, function length, parameters, and nesting. These rules are the part that the command cannot measure.

## Control flow

- Write simple and explicit control flow. Do not write recursion.
- Put a limit on everything. Give each loop, queue, and retry a maximum. If a loop must not end (an event loop), assert that.
- Split a compound condition into simple conditions with nested `if/else` branches. A reader must see each case as its own branch.
- When you write an `if`, make sure that an `else` is not necessary. Write code or an assertion for the case that you expect and for the case that you do not expect.
- State an invariant positively. Write `if (index < count)` with an `else` branch, not `if (index >= count)`.
- Push `if`s up and `for`s down. Keep the `switch` and `if` statements in the parent function. Move straight-line logic into helper functions.
- Keep state changes in the parent function. A helper calculates the change and the parent applies it. Keep leaf functions pure.

## Functions

- Keep each function at or below 70 lines. The command `pnpm limits` measures this limit.
- A good function has a small number of parameters, a simple return type, and the logic in the body.
- Prefer the simplest return type. `void` is better than `boolean`. `T` is better than `T | null`. `T | null` is better than a thrown error.
- Put a callback at the end of the parameter list. The callback runs last, so its position shows the control flow.

## Assertions

- Assert the preconditions of a function at the top. Assert the postconditions before the return.
- Pair assertions. Assert one property in two code paths. For example, assert data before a write and again after the read.
- Split compound assertions. Write `assert(a); assert(b);` and not `assert(a && b);`. A split assertion tells you which condition failed.
- Where a condition is very important and a surprise, write an assertion and not a comment. The assertion is stronger documentation.
- An assertion finds programmer errors and must crash. An operating error is expected and must have its own code path, not an assertion.
- Give each function a lower limit of two assertions. A function must not operate on data that it did not examine.
- Assert the positive space that you expect. Also assert the negative space that you do not expect. Bugs occur where data moves between the two spaces.
- In TypeScript, use `assert` from `node:assert`, or one small local `assert` function.

## Naming

- Find the correct nouns and verbs. A good name shows what a thing is or does.
- Do not abbreviate a name. Write `totalLatency` and not `totLat`. In scripts, write `--force` and not `-f`.
- Put units and qualifiers at the end of a name, largest first. Write `latencyMsMax` and not `maxLatencyMs`. Related names then line up and sort together.
- Give related names the same length where possible. `source` and `target` line up. `src` and `dest` do not.
- Give a helper the name of its caller as a prefix. Write `readSector` and `readSectorCallback`.
- Use a noun and not a participle. `pipeline` works as a section header and composes into `pipelineMax`. `preparing` does not.
- Give each item one name in the whole file. Do not give one name two meanings.
- Put important items at the top of the file. The `main` function goes first.

## Tests

- Test with correct data, with incorrect data, and with correct data that becomes incorrect.
- Test each limit and one step after the limit. Bugs occur at the limits.

## Variables and scope

- Declare a variable at the smallest possible scope. Keep the number of variables in scope small.
- Calculate or examine a variable near the line that uses it. Do not introduce a variable before it is necessary.
- Do not duplicate a variable and do not alias it. One copy cannot go out of sync.

## Off-by-one errors

- An index, a count, and a size are three different types. Index plus one gives a count. Count times unit gives a size.
- Show your intent with division. Say if the code must round down, round up, or divide with no remainder.

## Errors

- Write code for each error path. Do not catch an error and then do nothing.
- Pass each option to a library function explicitly at the call site. A changed library default then cannot cause a silent bug.
