import base64
import io
import os
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient
from PIL import Image
from guangyu_api import make_api


def image(size):
    out = io.BytesIO()
    Image.new('RGB', (size, size), 'white').save(out, 'PNG')
    return out.getvalue()


class APITest(unittest.TestCase):
    def setUp(self):
        self.calls = 0

        async def generate(rgb, prompt, seed):
            self.calls += 1
            self.assertEqual(len(rgb), 512*512*3)
            self.assertEqual((prompt, seed), ('test', 8))
            return image(512)

        self.a, self.b = 'a'*40, 'b'*40
        with patch.dict(os.environ, GUANGYU_KEYS=self.a+','+self.b):
            self.client = TestClient(make_api(generate))
        self.payload = dict(image=base64.b64encode(image(512)).decode(), prompt='test', seed=8)

    def send(self, key, **changes):
        return self.client.post('/v1/edit', headers={'Authorization': 'Bearer '+key},
                                json={**self.payload, **changes})

    def test_two_devices(self):
        for key in (self.a, self.b):
            response = self.send(key)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.headers['cache-control'], 'no-store')
            self.assertEqual(response.content, image(512))
        self.assertEqual(self.calls, 2)

    def test_reject_before_inference(self):
        self.assertEqual(self.send('x'*40).status_code, 401)
        for changes in [dict(seed=True), dict(image='bad'), dict(prompt=''), dict(seed=-1),
                        dict(image=base64.b64encode(image(256)).decode()), dict(url='not accepted')]:
            self.assertEqual(self.send(self.a, **changes).status_code, 400)
        self.assertEqual(self.send(self.a, image='X'*(3*1024*1024)).status_code, 413)
        self.assertEqual(self.calls, 0)

    def test_no_key_no_service(self):
        with patch.dict(os.environ, GUANGYU_KEYS=''):
            with self.assertRaises(RuntimeError):
                make_api(None)


if __name__ == '__main__':
    unittest.main()
