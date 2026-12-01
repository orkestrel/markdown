# Markdown

What block parsing, fenced code blocks, GFM tables, inline spans, escaping, HTML sanitization, and `MarkdownLineIterator` lookahead do across every rule and transition.

## Reading

- A row is one rule. Its condition columns are checks on a subject, a blank cell is no check, and the row matches when every check is met.
- A check is `x`, `not x`, `a | b`, `none a | b`, `> 5`, `< 5`, `>= 5`, `<= 5`, `5..10`, or `outside 5..10`. Inside a table, write the bar as `\|`.
- Its outcome columns are what it concludes, one value a cell. Every row that matches speaks, and no two say different things of one subject.
- A state of `holds` is true of the library today and is verified against real `parseMarkdown`, `parseInline`, `delimiterToAlignments`, `unescapeText`, `renderMarkdownHTML`, and `MarkdownLineIterator` calls.

## Axes

| column    | part      | from                                                                          |
| --------- | --------- | ----------------------------------------------------------------------------- |
| area      | condition | `MARKDOWN_AREAS`: `block`, `fence`, `table`, `inline`, `escaping`, `iterator` |
| condition | condition | `MARKDOWN_CONDITIONS`: rule case under test, or `na` for iterator transitions |
| flag      | condition | secondary boolean switch (`true`, `false`, or `na` when inapplicable)         |
| from      | condition | `MARKDOWN_ITERATOR_STATES`: `primed`, `exhausted`, or `na` for parsing rules  |
| event     | condition | `MARKDOWN_ITERATOR_EVENTS`: `peek`, `consume`, or `na` for parsing rules      |
| hasNext   | condition | whether another index remains (`true`, `false`, or `na` for parsing rules)    |
| behavior  | outcome   | observed parser, renderer, or iterator outcome for the subject                |
| element   | outcome   | resulting node element name or `html` / `iterator` (`na` on transition rows)  |
| to        | outcome   | target state (`primed`, `exhausted`, or `na` on non-transition rows)          |

## Block structure and recursion cap

How top-level block dispatch resolves headings, thematic breaks, blockquotes, lists, and `MAX_DEPTH` degradation.

| id         | area  | condition        | flag | from | event | hasNext | behavior         | element       | to  | why                                                                      | state | today |
| ---------- | ----- | ---------------- | ---- | ---- | ----- | ------- | ---------------- | ------------- | --- | ------------------------------------------------------------------------ | ----- | ----- |
| markdown-1 | block | atxHeading1To6   |      |      |       |         | headingBlock     | heading       | na  | ATX headings with one to six hashes and a space emit a heading block.    | holds |       |
| markdown-2 | block | sevenHashes      |      |      |       |         | degradesPara     | paragraph     | na  | Seven leading hashes exceed the heading bound and parse as a paragraph.  | holds |       |
| markdown-3 | block | hashNoSpace      |      |      |       |         | degradesPara     | paragraph     | na  | Hashes without a trailing space parse as a paragraph.                    | holds |       |
| markdown-4 | block | thematicBreak3   |      |      |       |         | thematicBreak    | thematicBreak | na  | Three or more matching rule markers emit a thematicBreak.                | holds |       |
| markdown-5 | block | twoDashes        |      |      |       |         | degradesPara     | paragraph     | na  | Two dashes fall short of a thematic break and parse as a paragraph.      | holds |       |
| markdown-6 | block | blockquoteMarker |      |      |       |         | nestedBlockquote | blockquote    | na  | Leading greater-than markers group lines into a blockquote.              | holds |       |
| markdown-7 | block | listBulletMarker |      |      |       |         | listBlock        | list          | na  | Bullet and ordered item markers open a list block.                       | holds |       |
| markdown-8 | block | quoteAtMaxDepth  |      |      |       |         | degradesPara     | paragraph     | na  | Nesting at or past MAX_DEPTH caps recursion and degrades to a paragraph. | holds |       |

## Fenced code blocks

How backtick and tilde fences open, reject mismatched closers, and terminate.

| id          | area  | condition          | flag | from | event | hasNext | behavior       | element   | to  | why                                                              | state | today |
| ----------- | ----- | ------------------ | ---- | ---- | ----- | ------- | -------------- | --------- | --- | ---------------------------------------------------------------- | ----- | ----- |
| markdown-9  | fence | backtickMatchClose |      |      |       |         | closedVerbatim | codeBlock | na  | Matching backtick fences capture verbatim body lines verbatim.   | holds |       |
| markdown-10 | fence | tildeInBacktick    |      |      |       |         | staysOpen      | codeBlock | na  | A tilde run leaves a backtick fence open.                        | holds |       |
| markdown-11 | fence | backtickInTilde    |      |      |       |         | staysOpen      | codeBlock | na  | A backtick run leaves a tilde fence open.                        | holds |       |
| markdown-12 | fence | longerCloseRun     |      |      |       |         | closedVerbatim | codeBlock | na  | A closing fence at least as long as its opener closes the block. | holds |       |
| markdown-13 | fence | unterminatedFence  |      |      |       |         | runsToEof      | codeBlock | na  | An unterminated fence runs through end of input verbatim.        | holds |       |

## GFM tables

How pipe headers, delimiter alignment colons, and escaped pipes behave.

| id          | area  | condition            | flag | from | event | hasNext | behavior       | element   | to  | why                                                               | state | today |
| ----------- | ----- | -------------------- | ---- | ---- | ----- | ------- | -------------- | --------- | --- | ----------------------------------------------------------------- | ----- | ----- |
| markdown-14 | table | headerAndDelimiter   |      |      |       |         | parsedTable    | table     | na  | A pipe header followed by a delimiter row parses into a table.    | holds |       |
| markdown-15 | table | pipeWithoutDelimiter |      |      |       |         | degradesPara   | paragraph | na  | Pipe lines without a delimiter row stay a paragraph.              | holds |       |
| markdown-16 | table | columnAlignment      |      |      |       |         | alignedColumns | table     | na  | Delimiter colons assign left, center, right, or absent alignment. | holds |       |
| markdown-17 | table | escapedPipeCell      |      |      |       |         | literalPipe    | table     | na  | Backslash-escaped pipes stay literal within a table cell.         | holds |       |

## Inline spans and hard breaks

How emphasis, code spans, balanced links, images, and trailing spaces resolve.

| id          | area   | condition          | flag | from | event | hasNext | behavior        | element  | to  | why                                                                 | state | today |
| ----------- | ------ | ------------------ | ---- | ---- | ----- | ------- | --------------- | -------- | --- | ------------------------------------------------------------------- | ----- | ----- |
| markdown-18 | inline | emphasisMatched    |      |      |       |         | wrappedEmphasis | emphasis | na  | Matched delimiters wrap inline content in an emphasis node.         | holds |       |
| markdown-19 | inline | emphasisSpaceAfter |      |      |       |         | literalText     | text     | na  | A delimiter followed by whitespace remains literal text.            | holds |       |
| markdown-20 | inline | codeSpanPadded     |      |      |       |         | trimmedOneSpace | codeSpan | na  | Code spans trim one leading and trailing padding space around text. | holds |       |
| markdown-21 | inline | codeSpanAllSpaces  |      |      |       |         | keptWhitespace  | codeSpan | na  | All-whitespace code spans preserve spaces literally.                | holds |       |
| markdown-22 | inline | linkBalanced       |      |      |       |         | parsedLink      | link     | na  | Balanced bracket labels and escaped destinations parse into a link. | holds |       |
| markdown-23 | inline | imageWithDest      |      |      |       |         | parsedImage     | image    | na  | Exclamation brackets with a destination parse into an image.        | holds |       |
| markdown-24 | inline | imageNoDest        |      |      |       |         | literalText     | text     | na  | Exclamation brackets without a destination remain literal text.     | holds |       |
| markdown-25 | inline | hardBreakInternal  |      |      |       |         | emittedBreak    | break    | na  | Two or more trailing spaces before a newline emit a break.          | holds |       |
| markdown-26 | inline | hardBreakAtEnd     |      |      |       |         | omittedBreak    | text     | na  | Trailing spaces at paragraph end emit no break.                     | holds |       |

## Escaping and HTML sanitization

How backslash punctuation escapes and HTML rendering security guards operate.

| id          | area     | condition            | flag  | from | event | hasNext | behavior         | element | to  | why                                                               | state | today |
| ----------- | -------- | -------------------- | ----- | ---- | ----- | ------- | ---------------- | ------- | --- | ----------------------------------------------------------------- | ----- | ----- |
| markdown-27 | escaping | escapablePunctuation |       |      |       |         | unescapedLiteral | text    | na  | Backslash before ASCII punctuation unescapes to the literal char. | holds |       |
| markdown-28 | escaping | nonEscapableChar     |       |      |       |         | keptBackslash    | text    | na  | Backslash before a non-punctuation character remains literal.     | holds |       |
| markdown-29 | escaping | trailingBackslash    |       |      |       |         | keptBackslash    | text    | na  | A trailing backslash at end of input stays literal.               | holds |       |
| markdown-30 | escaping | xssLinkScheme        | true  |      |       |         | sanitizedHref    | html    | na  | HTML rendering strips unsafe link schemes when flag is true.      | holds |       |
| markdown-31 | escaping | xssRawScript         | false |      |       |         | escapedHtml      | html    | na  | HTML rendering escapes raw tags in text when flag is false.       | holds |       |

## Line-iterator lookahead and transitions

How `MarkdownLineIterator` starts on empty input and transitions across `primed` and `exhausted` states.

| id          | area     | condition  | flag | from      | event   | hasNext       | behavior          | element  | to        | why                                                                | state | today |
| ----------- | -------- | ---------- | ---- | --------- | ------- | ------------- | ----------------- | -------- | --------- | ------------------------------------------------------------------ | ----- | ----- |
| markdown-32 | iterator | emptyInput |      |           |         |               | startsExhausted   | iterator | na        | Empty line iterators yield undefined immediately.                  | holds |       |
| markdown-33 | iterator | transition |      | primed    | peek    | true \| false | yieldsLookahead   | na       | primed    | Peeking while in primed reads lookahead without consuming.         | holds |       |
| markdown-34 | iterator | transition |      | primed    | consume | true          | advancesLookahead | na       | primed    | Consuming while in primed advances lookahead when hasNext is true. | holds |       |
| markdown-35 | iterator | transition |      | primed    | consume | false         | becomesDone       | na       | exhausted | Consuming while in primed enters exhausted when hasNext is false.  | holds |       |
| markdown-36 | iterator | transition |      | exhausted | peek    | true \| false | readsUndefined    | na       | exhausted | Peeking while in exhausted yields undefined lookahead.             | holds |       |
| markdown-37 | iterator | transition |      | exhausted | consume | true \| false | staysDone         | na       | exhausted | Consuming while in exhausted stays done.                           | holds |       |
