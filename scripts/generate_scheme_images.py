"""Generate crisp, text-free Indian welfare scheme sector images via Hugging Face FLUX.1-schnell."""
from pathlib import Path
from PIL import Image
from gradio_client import Client

OUT_DIR = Path(__file__).resolve().parent.parent / "public" / "hero"
OUT_DIR.mkdir(parents=True, exist_ok=True)

ASSETS = [
    (
        "sector-agriculture.jpg",
        "Editorial documentary photograph of an Indian farmer smiling while inspecting lush green paddy crops beside modern solar-powered drip irrigation in rural Maharashtra at golden sunrise, natural candid lighting, 50mm DSLR lens, crisp focus, rich authentic green and earth tones, no text, no letters, no logos, no screens, no watermarks",
    ),
    (
        "sector-education.jpg",
        "Editorial documentary photograph of two Indian university students studying together at a sunlit wooden desk with notebooks and a plain silver laptop inside a bright modern college library overlooking green courtyard trees, authentic casual Indian clothing, natural window light, 50mm DSLR lens, crisp focus, no text, no readable book covers, no logos, no watermarks",
    ),
    (
        "sector-business.jpg",
        "Editorial documentary photograph of a confident Indian woman micro-entrepreneur in a bright tidy handloom and tailoring workshop, vibrant neatly stacked cotton fabrics and a sewing machine, warm natural daylight through large windows, authentic candid smile, 50mm DSLR lens, crisp focus, no text, no signs, no logos, no watermarks",
    ),
]


def main() -> None:
    client = Client("black-forest-labs/FLUX.1-schnell")
    for filename, prompt in ASSETS:
        out_path = OUT_DIR / filename
        print(f"Generating {filename}...")
        result_path, seed = client.predict(
            prompt=prompt,
            seed=0,
            randomize_seed=True,
            width=1024,
            height=640,
            num_inference_steps=4,
            api_name="/infer",
        )
        src = result_path["path"] if isinstance(result_path, dict) else result_path
        img = Image.open(src).convert("RGB")
        img.save(out_path, format="JPEG", quality=85, optimize=True)
        print(f"Saved {out_path} ({img.size[0]}x{img.size[1]}, {out_path.stat().st_size // 1024} KB, seed={seed})")


if __name__ == "__main__":
    main()
