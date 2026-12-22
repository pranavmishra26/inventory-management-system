const { testDatabase, verifyConnection } = require('./database');

test('test target is explicit and unambiguous', () => {
  expect(testDatabase('postgres://localhost/app_test')).toBe('app_test');
  for (const url of [undefined, 'postgres://localhost/app', 'postgres://localhost/app_test2',
    'postgres://localhost/app_test?database=live', 'file:///app_test', 'postgres://localhost/live/foo_test']) {
    expect(() => testDatabase(url)).toThrow();
  }
});

test('abort on unexpected connected database', async () => {
  await expect(verifyConnection({ $queryRaw: async () => [{ name: 'other_test' }] })).rejects.toThrow(/differs/);
});
