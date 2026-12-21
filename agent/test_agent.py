import json
import unittest
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient
from app.main import app, ENDPOINT


class DecisionTest(unittest.TestCase):
    def test_no_key(self):
        with patch.dict("os.environ", {"GROQ_API_KEY": ""}), TestClient(app) as client:
            result = client.post("/choose", json={"prompt": "Select", "options": ["A"]})
            self.assertEqual(result.json(), {"choice": None})

    def test_groq_index(self):
        for index, status in [(1, 200), (-1, 502), (2, 502), (True, 502), ("invented", 502)]:
            async def mock(url, **kwargs):
                self.assertEqual(url, ENDPOINT)
                self.assertEqual(kwargs["headers"]["Authorization"], "Bearer test")
                return httpx.Response(200, request=httpx.Request("POST", url),
                    json={"choices": [{"message": {"content": json.dumps({"index": index})}}]})

            with patch.dict("os.environ", {"GROQ_API_KEY": "test"}), TestClient(app) as client:
                with patch.object(app.state.client, "post", mock):
                    result = client.post("/choose", json={"prompt": "Select", "options": ["A", "B"]})
                    self.assertEqual(result.status_code, status)
                    if status == 200:
                        self.assertEqual(result.json(), {"choice": "B"})
