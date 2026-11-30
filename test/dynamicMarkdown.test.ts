import test from 'node:test';
import assert from 'node:assert/strict';

import { parsePropsString, parsePropValue, sanitizeUrl } from '../src/lib/propParser.ts';

test('1. parsePropValue: correctly parses primitives and literals without eval', () => {
  assert.equal(parsePropValue('"hello world"'), 'hello world');
  assert.equal(parsePropValue("'single quoted'"), 'single quoted');
  assert.equal(parsePropValue('`template string`'), 'template string');
  assert.equal(parsePropValue('42'), 42);
  assert.equal(parsePropValue('{42}'), 42);
  assert.equal(parsePropValue('{true}'), true);
  assert.equal(parsePropValue('{false}'), false);
  assert.equal(parsePropValue('{null}'), null);
  assert.equal(parsePropValue('{undefined}'), undefined);
});

test('2. parsePropValue: correctly parses arrays and objects without eval', () => {
  const parsedArray = parsePropValue("{['one', 'two', 'three']}");
  assert.deepEqual(parsedArray, ['one', 'two', 'three']);

  const parsedNumbers = parsePropValue('{[1, 2, 3]}');
  assert.deepEqual(parsedNumbers, [1, 2, 3]);

  const parsedObj = parsePropValue("{{ 2: 'captured outer variable' }}");
  assert.deepEqual(parsedObj, { '2': 'captured outer variable' });

  const parsedComplex = parsePropValue(
    "[{ label: 'Old (bridge)', values: ['Async JSON', 'Batch'] }]"
  );
  assert.ok(Array.isArray(parsedComplex));
  assert.equal((parsedComplex as Array<{ label: string }>)[0].label, 'Old (bridge)');
});

test('3. parsePropsString: extracts full prop dictionary from JSX-style attribute strings', () => {
  const propString =
    'language="typescript" title="example.ts" showLineNumbers highlightLines={[2, 5]} annotations={{ 2: "note" }}';
  const props = parsePropsString(propString);

  assert.equal(props.language, 'typescript');
  assert.equal(props.title, 'example.ts');
  assert.equal(props.showLineNumbers, true);
  assert.deepEqual(props.highlightLines, [2, 5]);
  assert.deepEqual(props.annotations, { '2': 'note' });
});

test('4. parsePropsString: handles boolean flags without values', () => {
  const propString = 'showLineNumbers inline';
  const props = parsePropsString(propString);

  assert.equal(props.showLineNumbers, true);
  assert.equal(props.inline, true);
});

test('5. parsePropsString: handles template literal code containing braces and backticks safely', () => {
  const propString =
    'language="javascript" code={`function test() { return { x: 1 }; }`}';
  const props = parsePropsString(propString);

  assert.equal(props.language, 'javascript');
  assert.equal(props.code, 'function test() { return { x: 1 }; }');
});

test('6. parsePropValue: malformed JSON returns the raw string safely instead of crashing', () => {
  const rawMalformed = '{[unquoted_broken_array}';
  const result = parsePropValue(rawMalformed);
  assert.equal(result, '[unquoted_broken_array');
});

test('7. sanitizeUrl: rejects javascript:, data:, vbscript:, and file: schemes', () => {
  assert.equal(sanitizeUrl('javascript:alert(1)'), '#');
  assert.equal(sanitizeUrl('JAVASCRIPT:alert(document.cookie)'), '#');
  assert.equal(sanitizeUrl('   javascript:void(0) '), '#');
  assert.equal(sanitizeUrl('data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg=='), '#');
  assert.equal(sanitizeUrl('vbscript:msgbox("hello")'), '#');
  assert.equal(sanitizeUrl('file:///etc/passwd'), '#');
  assert.equal(sanitizeUrl('java\0script:alert(1)'), '#');
});

test('8. sanitizeUrl: permits safe web protocols and relative paths', () => {
  assert.equal(sanitizeUrl('https://react.dev/reference'), 'https://react.dev/reference');
  assert.equal(sanitizeUrl('http://localhost:5173'), 'http://localhost:5173');
  assert.equal(sanitizeUrl('/notes/javascript-closures'), '/notes/javascript-closures');
  assert.equal(sanitizeUrl('#first-heading'), '#first-heading');
  assert.equal(sanitizeUrl('mailto:developer@example.com'), 'mailto:developer@example.com');
  assert.equal(sanitizeUrl('./relative-path'), './relative-path');
});

test('9. Security: component props cannot execute code and remain passive strings', () => {
  const dangerousPropString =
    'title="<script>alert(1)</script>" onClick="{() => alert(1)}"';
  const props = parsePropsString(dangerousPropString);

  // Strings are preserved as passive data, never evaluated
  assert.equal(props.title, '<script>alert(1)</script>');
  assert.equal(typeof props.onClick, 'string');
  assert.equal(props.onClick, '() => alert(1)');
});

test('10. Robustness: deeply nested braces and unclosed delimiters do not crash or loop', () => {
  const deeplyNested = '{{{{{{{{[[[test]]]}}}}}}}}';
  const parsed = parsePropValue(deeplyNested);
  assert.ok(parsed !== undefined);

  const unclosedQuotes = 'title="unclosed string without end';
  const props1 = parsePropsString(unclosedQuotes);
  assert.equal(props1.title, 'unclosed string without end');

  const unclosedBraces = 'items={[1, 2, 3';
  const props2 = parsePropsString(unclosedBraces);
  assert.equal(props2.items, '{[1, 2, 3');
});
