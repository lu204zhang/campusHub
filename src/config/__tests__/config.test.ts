import mongoose from 'mongoose';

import { connectToDatabase } from '../database';
import { getAllowedOrigins, getJwtSecret, getPort } from '../env';

const originalEnv = {
  PORT: process.env.PORT,
  MONGODB_URI: process.env.MONGODB_URI,
  JWT_SECRET: process.env.JWT_SECRET,
  CLIENT_ORIGIN: process.env.CLIENT_ORIGIN,
};

function restoreEnv(name: keyof typeof originalEnv): void {
  const value = originalEnv[name];
  if (value === undefined) {
    delete process.env[name];
  } else {
    process.env[name] = value;
  }
}

afterEach(() => {
  restoreEnv('PORT');
  restoreEnv('MONGODB_URI');
  restoreEnv('JWT_SECRET');
  restoreEnv('CLIENT_ORIGIN');
});

describe('getAllowedOrigins', () => {
  it('returns no origins when CLIENT_ORIGIN is unset', () => {
    delete process.env.CLIENT_ORIGIN;

    expect(getAllowedOrigins()).toEqual([]);
  });

  it('parses a comma-separated list and normalizes a trailing slash', () => {
    process.env.CLIENT_ORIGIN = 'https://campushub-client.onrender.com/, http://localhost:5173';

    expect(getAllowedOrigins()).toEqual([
      'https://campushub-client.onrender.com',
      'http://localhost:5173',
    ]);
  });

  it.each([
    ['a wildcard', '*'],
    ['a value without a scheme', 'campushub-client.onrender.com'],
    ['an origin with a path', 'https://campushub-client.onrender.com/app'],
    ['a non-http scheme', 'ftp://campushub-client.onrender.com'],
    ['an origin with credentials', 'https://user:pass@campushub-client.onrender.com'],
  ])('rejects %s', (_label, value) => {
    process.env.CLIENT_ORIGIN = value;

    expect(() => getAllowedOrigins()).toThrow('CLIENT_ORIGIN entry');
  });
});

describe('getJwtSecret', () => {
  it('rejects a missing JWT_SECRET', () => {
    delete process.env.JWT_SECRET;

    expect(() => getJwtSecret()).toThrow('JWT_SECRET environment variable must be set');
  });

  it('rejects a JWT_SECRET shorter than 32 characters', () => {
    process.env.JWT_SECRET = 'too-short';

    expect(() => getJwtSecret()).toThrow('at least 32 characters');
  });

  it('returns the secret as bytes for signing and verification', () => {
    process.env.JWT_SECRET = 'a'.repeat(32);

    expect(getJwtSecret()).toEqual(new TextEncoder().encode('a'.repeat(32)));
  });
});

describe('getPort', () => {
  it('defaults to 3000 when PORT is unset', () => {
    delete process.env.PORT;

    expect(getPort()).toBe(3000);
  });

  it('reads PORT from the environment', () => {
    process.env.PORT = '8080';

    expect(getPort()).toBe(8080);
  });
});

describe('connectToDatabase', () => {
  it('rejects when MONGODB_URI is unset', async () => {
    delete process.env.MONGODB_URI;

    await expect(connectToDatabase()).rejects.toThrow(
      'MONGODB_URI environment variable is required to connect to the database.',
    );
  });

  it('connects using MONGODB_URI', async () => {
    process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/campushub-test';
    const connectSpy = jest.spyOn(mongoose, 'connect').mockResolvedValueOnce(mongoose);

    try {
      await expect(connectToDatabase()).resolves.toBe(mongoose);
      expect(connectSpy).toHaveBeenCalledWith('mongodb://127.0.0.1:27017/campushub-test');
    } finally {
      connectSpy.mockRestore();
    }
  });
});
