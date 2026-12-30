import json
from urllib.request import Request, urlopen

url = "http://localhost:11434/api/chat"

payload = {
    "model": "qwen3.5:4b",
    "messages": [
        {"role": "user", "content": "Bonjour ! Présente-toi en une phrase."}
    ],
    "stream": False,
}

request = Request(
    url,
    data=json.dumps(payload).encode("utf-8"),
    headers={"Content-Type": "application/json"},
    method="POST",
)

with urlopen(request) as response:
    result = json.load(response)

print(result["message"]["content"])
