import noFlagGroup from './noFlagGroup.js'
import { Linter } from 'eslint'
import ts from 'typescript-eslint'
import { describe, expect, it } from 'vitest'

const linter = new Linter({ configType: 'flat' })
const config = [
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { parser: ts.parser },
    plugins: { state: { rules: { 'no-flag-group': noFlagGroup } } },
    rules: { 'state/no-flag-group': 'error' },
  },
]

const problemsOf = (code, file = 'src/shared/ui/a.tsx') =>
  linter
    .verify(code, config, file)
    .map(({ line, message }) => `${line}: ${message.split('. ')[0]}`)

describe('no-flag-group', () => {
  it.each([
    [
      'two booleans of a type',
      'type A = {\n  isOpen: boolean\n  isBusy: boolean\n}',
      '3: `isOpen` and `isBusy` can hold a combination that means nothing',
    ],
    [
      'a value that can be null next to a boolean',
      'type A = {\n  error: Error | null\n  name: string\n  escalate: boolean\n}',
      '4: `error` and `escalate` can hold a combination that means nothing',
    ],
    [
      'two booleans of an interface',
      'interface A {\n  readonly isOpen: boolean\n  readonly isBusy: true | undefined\n}',
      '3: `isOpen` and `isBusy` can hold a combination that means nothing',
    ],
    [
      'two boolean props of a component',
      'const A = ({ a, b }: {\n  a: boolean\n  b: boolean\n}) => null',
      '3: `a` and `b` can hold a combination that means nothing',
    ],
    [
      'two boolean states of a component',
      'const A = () => {\n  const [a, setA] = useState(false)\n  const [b, setB] = React.useState<boolean>(readB())\n}',
      '3: `a` and `b` can hold a combination that means nothing',
    ],
    [
      'two states that can be empty',
      'function useA() {\n  const [a, setA] = useState<string>()\n  const [b, setB] = useState<null | string>(null)\n}',
      '3: `a` and `b` can hold a combination that means nothing',
    ],
    [
      'two boolean states with a negated start value',
      'const A = (p) => {\n  const [a, setA] = useState(!p)\n  const [b, setB] = useState(!p)\n}',
      '3: `a` and `b` can hold a combination that means nothing',
    ],
    [
      'two boolean states with a lazy start value',
      'const A = () => {\n  const [a, setA] = useState(() => false)\n  const [b, setB] = useState(() => true)\n}',
      '3: `a` and `b` can hold a combination that means nothing',
    ],
    [
      'two booleans in the start object of one state',
      'const A = () => {\n  const [a, setA] = useState({\n    isOpen: false,\n    isBusy: false,\n  })\n}',
      '4: `isOpen` and `isBusy` can hold a combination that means nothing',
    ],
    [
      'two members with a computed name',
      'type A = {\n  [k.a]: boolean\n  [k.b]: null\n}',
      '3: `k.a` and `k.b` can hold a combination that means nothing',
    ],
  ])('refuses %s', (_name, code, problem) => {
    expect(problemsOf(code)).toStrictEqual([problem])
  })

  it.each([
    [
      'a type',
      'type A = {\n  a: boolean\n  // eslint-disable-next-line state/no-flag-group -- the cause\n  b: boolean\n  c: null | string\n}',
    ],
    [
      'a component',
      'const A = () => {\n  const [a, setA] = useState(false)\n  // eslint-disable-next-line state/no-flag-group -- the cause\n  const [b, setB] = useState(false)\n  const [c, setC] = useState(null)\n}',
    ],
  ])('refuses a value that joins an accepted group of %s', (_name, code) => {
    expect(problemsOf(code)).toStrictEqual([
      '5: `a` and `c` can hold a combination that means nothing',
    ])
  })

  it.each([
    [
      'a union with one variant per state',
      "type A = { kind: 'idle' } | { error: Error; kind: 'failed' }",
    ],
    ['one boolean', 'type A = { isOpen: boolean; name: string }'],
    [
      'a row of data with two values that can be empty',
      'type A = { genre: string | undefined; hours: number | undefined }',
    ],
    [
      'optional members, which are the options of a caller',
      'type A = { isOpen: boolean; isBusy?: boolean }',
    ],
    [
      'one boolean in each of two types',
      'type A = { isOpen: boolean; inner: { isBusy: boolean } }',
    ],
    [
      'one boolean state in each of two components',
      'const A = () => { const [a, setA] = useState(false) }\nconst B = () => { const [b, setB] = useState(false) }',
    ],
    [
      'a boolean state and a text state',
      "const A = () => { const [a, setA] = useState(false); const [b, setB] = useState('') }",
    ],
    [
      'a start object with one boolean and one text',
      "const A = () => { const [a, setA] = useState({ isOpen: false, name: '' }) }",
    ],
    [
      'a start object with a named type, because the type gives the report',
      'const A = () => { const [a, setA] = useState<Panel>({ isOpen: false, isBusy: false }) }',
    ],
    [
      'a call of a different function',
      'const A = () => { const [a] = useThing(false); const [b] = useThing(false) }',
    ],
  ])('passes %s', (_name, code) => {
    expect(problemsOf(code)).toStrictEqual([])
  })

  it('passes a row of outside data in src/shared/parse/', () => {
    expect(
      problemsOf(
        'type Row = {\n  isReleased: boolean\n  rating: number | undefined\n}',
        'src/shared/parse/shell.ts',
      ),
    ).toStrictEqual([])
  })

  it.each([
    ['a parse folder of a feature', 'src/features/import/parse/row.ts'],
    ['a folder with a longer name', 'src/shared/parser/row.ts'],
  ])('refuses the same row in %s', (_name, file) => {
    expect(
      problemsOf(
        'type Row = {\n  isReleased: boolean\n  rating: number | undefined\n}',
        file,
      ),
    ).toStrictEqual([
      '3: `isReleased` and `rating` can hold a combination that means nothing',
    ])
  })
})
