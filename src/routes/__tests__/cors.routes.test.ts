import request from 'supertest';

import { createApp } from '../../createApp';
import { ResourceModel } from '../../models/Resource.model';
import { bearer } from '../../test/tokens';

const FRONTEND = 'https://campushub-client.onrender.com';
const OTHER_SITE = 'https://evil.example.com';

const app = createApp({ allowedOrigins: [FRONTEND] });

describe('CORS', () => {
  describe('preflight (OPTIONS)', () => {
    it('allows the configured frontend origin with the methods and headers the client uses', async () => {
      const response = await request(app)
        .options('/api/v1/reservations')
        .set('Origin', FRONTEND)
        .set('Access-Control-Request-Method', 'POST')
        .set('Access-Control-Request-Headers', 'authorization, content-type');

      expect(response.status).toBe(204);
      expect(response.headers['access-control-allow-origin']).toBe(FRONTEND);
      expect(response.headers['access-control-allow-methods']).toBe('GET, POST, PATCH, OPTIONS');
      expect(response.headers['access-control-allow-headers']).toBe('Authorization, Content-Type');
      expect(response.headers['access-control-max-age']).toBe('600');
      expect(response.headers['vary']).toContain('Origin');
    });

    it('is answered before authentication, so it never gets a 401', async () => {
      const response = await request(app)
        .options('/api/v1/resources')
        .set('Origin', FRONTEND)
        .set('Access-Control-Request-Method', 'GET');

      expect(response.status).toBe(204);
    });

    it('rejects an origin that is not configured', async () => {
      const response = await request(app)
        .options('/api/v1/reservations')
        .set('Origin', OTHER_SITE)
        .set('Access-Control-Request-Method', 'POST');

      expect(response.status).toBe(403);
      expect(response.headers['access-control-allow-origin']).toBeUndefined();
      expect(response.body).toMatchObject({ code: 'CORS_ORIGIN_NOT_ALLOWED' });
    });
  });

  describe('actual requests', () => {
    it('adds Access-Control-Allow-Origin for the configured frontend', async () => {
      await ResourceModel.create({ tenantId: 't', name: 'Room', type: 'ROOM', location: 'L' });

      const response = await request(app)
        .get('/api/v1/resources')
        .set('Origin', FRONTEND)
        .set('Authorization', await bearer({ tenantId: 't', userId: 'u' }));

      expect(response.status).toBe(200);
      expect(response.headers['access-control-allow-origin']).toBe(FRONTEND);
      expect(response.headers['access-control-allow-credentials']).toBeUndefined();
    });

    it('omits CORS headers for other origins, so browsers block the response', async () => {
      const response = await request(app).get('/api/v1/health').set('Origin', OTHER_SITE);

      expect(response.headers['access-control-allow-origin']).toBeUndefined();
    });

    it('never answers with a wildcard origin', async () => {
      const response = await request(app).get('/api/v1/health').set('Origin', FRONTEND);

      expect(response.headers['access-control-allow-origin']).not.toBe('*');
    });

    it('serves same-origin and non-browser requests (no Origin header) as before', async () => {
      const response = await request(app).get('/api/v1/health');

      expect(response.status).toBe(200);
      expect(response.headers['access-control-allow-origin']).toBeUndefined();
    });
  });

  it('allows no cross-origin callers when no origins are configured', async () => {
    const sameOriginOnly = createApp({ allowedOrigins: [] });

    const response = await request(sameOriginOnly)
      .options('/api/v1/resources')
      .set('Origin', FRONTEND)
      .set('Access-Control-Request-Method', 'GET');

    expect(response.status).toBe(403);
  });
});
