import { hashPassword, verifyPassword } from '../password';

describe('password hashing', () => {
  it('produces a self-describing scrypt hash that verifies the original password', async () => {
    const hash = await hashPassword('correct horse battery staple');

    expect(hash).toMatch(/^scrypt\$32768\$8\$1\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
    expect(hash).not.toContain('correct horse');
    await expect(verifyPassword('correct horse battery staple', hash)).resolves.toBe(true);
  });

  it('rejects a wrong password', async () => {
    const hash = await hashPassword('correct horse battery staple');

    await expect(verifyPassword('correct horse battery stapler', hash)).resolves.toBe(false);
  });

  it('uses a fresh salt each time, so equal passwords get different hashes', async () => {
    const [first, second] = await Promise.all([
      hashPassword('same password'),
      hashPassword('same password'),
    ]);

    expect(first).not.toBe(second);
  });

  it.each([
    ['an empty string', ''],
    ['another algorithm', 'bcrypt$2b$10$abc$def'],
    ['missing parts', 'scrypt$32768$8$1$c2FsdA=='],
    ['a hash of the wrong length', 'scrypt$32768$8$1$c2FsdA==$c2hvcnQ='],
  ])('treats %s as a non-match instead of throwing', async (_label, storedHash) => {
    await expect(verifyPassword('anything', storedHash)).resolves.toBe(false);
  });
});
