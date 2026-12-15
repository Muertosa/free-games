"""Translate public game descriptions on the catalog runner, never in the browser."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import urllib.request
import zipfile

MODEL = "translate-en_ru-1_9"
SHA256 = "591d743ae103752b88ffc38785c50421320f4eff93c8967e0d3d2e14d4e27811"
ROOT = Path(os.environ.get("ZD_TRANSLATION_DIR") or Path(tempfile.gettempdir()) / "zd-en-ru")
ROOT.mkdir(parents=True, exist_ok=True)
sys.path.insert(0, str(ROOT))
if os.getenv("GITHUB_ACTIONS") == "true" and not (ROOT / "ctranslate2").is_dir():
    subprocess.run([sys.executable, "-m", "pip", "install", "--quiet", "--disable-pip-version-check",
                    "--only-binary=:all:", "--target", str(ROOT), "ctranslate2==4.6.0",
                    "sentencepiece==0.2.1", "numpy==2.2.6"], check=True, stdout=sys.stderr, timeout=75)

import ctranslate2
import sentencepiece

texts = json.loads(sys.stdin.buffer.read())
archive = ROOT / "en_ru.zip"
if not archive.is_file():
    with urllib.request.urlopen(f"https://argos-net.com/v1/{MODEL}.argosmodel", timeout=35) as response:
        with archive.open("wb") as target:
            for block in iter(lambda: response.read(1024 * 1024), b""):
                target.write(block)
digest = hashlib.sha256()
with archive.open("rb") as source:
    for block in iter(lambda: source.read(1024 * 1024), b""):
        digest.update(block)
if digest.hexdigest() != SHA256:
    raise ValueError("Invalid Argos English-Russian archive")
with zipfile.ZipFile(archive) as source:
    for name in ("model/model.bin", "model/config.json", "model/shared_vocabulary.json", "sentencepiece.model"):
        source.extract(f"{MODEL}/{name}", ROOT)
os.chdir(ROOT)
directory = Path(MODEL)
tokenizer = sentencepiece.SentencePieceProcessor(model_file=str(directory / "sentencepiece.model"))
model = ctranslate2.Translator(str(directory / "model"), device="cpu", compute_type="int8", intra_threads=2)
result = model.translate_batch(tokenizer.encode(texts, out_type=str), beam_size=4, max_decoding_length=180)
print(json.dumps([tokenizer.decode(row.hypotheses[0]) for row in result], ensure_ascii=True))
