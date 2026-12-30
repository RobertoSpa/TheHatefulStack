const SKILL = 'See .claude/skills/penno/SKILL.md'

export const bannedInTests = [
  {
    message: `A mock asserts how the code talks to a collaborator, not what it did. Give the module a real dependency built by createNull(). ${SKILL}`,
    selector:
      'CallExpression[callee.object.name=/^(vi|jest)$/][callee.property.name=/^(mock|doMock|spyOn|mocked)$/]',
  },
  {
    message: `A test id is a hook that only the test uses, so it tests the markup and not the behavior. Query by role, by label, or by visible text. ${SKILL}`,
    selector:
      'MemberExpression[property.name=/^(get|query|find)(All)?ByTestId$/]',
  },
  {
    message: `A snapshot asserts nothing, because a wrong output is accepted the moment it is written. Name the value that you expect. ${SKILL}`,
    selector: 'MemberExpression[property.name=/^toMatch(Inline)?Snapshot$/]',
  },
  {
    message: `An empty catch block turns a thrown error into a pass. Assert on the rejection with expect(...).rejects or expect(...).toThrow(). ${SKILL}`,
    selector: 'CatchClause > BlockStatement[body.length=0]',
  },
]

export const bannedEverywhere = [
  {
    message: `The clock is infrastructure. Take it from a wrapper in src/shared/infrastructure/ that exports create() and createNull(). ${SKILL}`,
    selector: 'NewExpression[callee.name="Date"]',
  },
  {
    message: `The environment is infrastructure. Read it one time in a wrapper in src/shared/infrastructure/ and pass the value down. ${SKILL}`,
    selector: 'MemberExpression[object.name="process"][property.name="env"]',
  },
]

export const bannedProperties = [
  {
    message: `The clock is infrastructure. Take it from a wrapper in src/shared/infrastructure/ that exports create() and createNull(). ${SKILL}`,
    object: 'Date',
    property: 'now',
  },
  {
    message: `A random number is infrastructure, and it makes a flaky test. Take it from a wrapper in src/shared/infrastructure/. ${SKILL}`,
    object: 'Math',
    property: 'random',
  },
]
