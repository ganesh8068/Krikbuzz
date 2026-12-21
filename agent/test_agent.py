import unittest
from unittest.mock import patch
import httpx
from fastapi.testclient import TestClient
from app.main import app

class DecisionTest(unittest.TestCase):
    def test_fallback(self):
        with patch.dict("os.environ", {"XAI_API_KEY": ""}), TestClient(app) as client:
            self.assertEqual(client.post("/choose", json={"prompt":"Select","options":["A"]}).json(), {"choice":None})

    def test_grok_index(self):
        for raw, status in [("1",200), ("-1",502), ("Invented score",502)]:
            async def mock(*args, **kwargs):
                return httpx.Response(200, request=httpx.Request("POST","https://api.x.ai/v1/responses"),
                    json={"output":[{"content":[{"type":"output_text","text":raw}]}]})
            with patch.dict("os.environ", {"XAI_API_KEY": "test"}), TestClient(app) as client:
                with patch.object(app.state.client, "post", mock):
                    result=client.post("/choose", json={"prompt":"Select","options":["A","B"]})
                    self.assertEqual(result.status_code,status)
                    if status==200:
                        self.assertEqual(result.json(),{"choice":"B"})

    def test_local_intent_is_constrained(self):
        for raw, expected in [('"batting"', 'batting'), ('"999 runs"', None)]:
            async def mock(*args, **kwargs):
                return httpx.Response(200, request=httpx.Request("POST","http://localhost"),
                    json={"response":raw})
            with patch.dict("os.environ", {"XAI_API_KEY":"", "LOCAL_ASK_MODEL":"test"}), TestClient(app) as client:
                with patch.object(app.state.client, "post", mock):
                    result=client.post("/choose",json={"prompt":"Match question: at the crease?", "options":["unknown","batting"]})
                    self.assertEqual(result.json(),{"choice":expected})
