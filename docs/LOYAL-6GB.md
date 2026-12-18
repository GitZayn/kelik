# Loyal 6GB in Kelik — run a big model on your own PC

Loyal 6GB is an optional local brain for Kelik. It is **not** bundled
inside Kelik and **not** hosted on any Kelik/Zee Developers server.
You download it once on your own PC, run it there, and Kelik connects
to it on the same computer. No API key and no per-message cost.

## What it is (and honest limits)

- A 27B ternary model (26.90B parameters) in one 6.16 GB GGUF file,
  262K context, thinking and tool calls, by **LoyalAI**, built on
  **Qwen3.8-27B** by the Qwen team. Both are licensed under the
  **Apache License 2.0** — credit to LoyalAI and the Qwen team.
  Source: https://huggingface.co/LoyalAI/loyal-6gb
- It is a **first checkpoint and still being trained**. Its published
  benchmark scores are the maker's own; Kelik has not independently
  verified them.
- It is **text-only**: it cannot see your screen or images. Kelik
  never sends it screenshots and never claims it saw one. Chat,
  planning and text/page work suit it; precise screen-clicking is
  weaker than with a vision model (Gemini/Groq/Ollama vision).
- It needs about **8 GB of free RAM or GPU memory** for the weights
  plus extra for context; a 16 GB PC is recommended. On CPU only it
  will be slow. Lower `--ctx-size` if memory does not fit.
- A stock llama.cpp **will not load it**: the ternary weights need
  Loyal's patched llama.cpp build (step 2).

## Step 1 — Download the model (once, 6.16 GB)

Download the whole repository (model + runtime patch files), not
just the GGUF:

```sh
hf download LoyalAI/loyal-6gb --local-dir loyal-6gb
```

No Hugging Face CLI? Download `loyal-6gb.gguf` and the `runtime/`
folder from https://huggingface.co/LoyalAI/loyal-6gb instead.
File check: `loyal-6gb.gguf`, 6,163,839,520 bytes, SHA-256
`fd6c4ab8bad7bd626b70c14fe139818b2501c54ced96130672afc01aed8ec079`.

## Step 2 — Build the patched llama.cpp (once)

You need Git and CMake (on Windows also Visual Studio Build Tools).
From the folder next to your `loyal-6gb` download:

```sh
git clone https://github.com/ggml-org/llama.cpp
cd llama.cpp
git checkout $(cat ../loyal-6gb/runtime/llama-cpp-base-commit.txt)
git apply ../loyal-6gb/runtime/llama-cpp-explicit-post.patch
cmake -B build -DGGML_CUDA=ON
cmake --build build -j --target llama-server
```

No NVIDIA GPU? Drop `-DGGML_CUDA=ON` for a CPU build.

## Step 3 — Start the model on your PC

```sh
./build/bin/llama-server \
  --model ../loyal-6gb/loyal-6gb.gguf \
  --alias loyal \
  --ctx-size 32768 \
  --gpu-layers 99 \
  --flash-attn on \
  --jinja \
  --reasoning-format deepseek \
  --temp 1.0 --top-p 0.95 --top-k 20 --min-p 0 \
  --presence-penalty 1.5 \
  --host 127.0.0.1 --port 8080
```

Notes: `--ctx-size 32768` is a safe start (the model supports
262144, but a huge context needs much more memory). CPU only: use
`--gpu-layers 0`. Windows: the program is
`build\bin\Release\llama-server.exe`. Keep this window open while
you use Kelik — closing it stops the brain. It listens on
127.0.0.1 only, so other computers cannot reach it.

## Step 4 — Connect Kelik

1. Open Kelik → Settings → Model.
2. Provider: **Loyal 6GB (local on this PC, free, no key)**.
3. Leave Model name and Base URL blank (defaults: `loyal`,
   `http://127.0.0.1:8080/v1`). No API key.
4. Save settings, then press **Test API**. It must say the local
   model is working. If it cannot reach the model, Kelik says so
   plainly — start the llama-server window (step 3) and test again.

That is the whole connection: Kelik sends chat/action requests to
`http://127.0.0.1:8080/v1/chat/completions` on your own PC, with
the maker's recommended presence penalty of 1.5 for tool work and
thinking off so each agent step stays fast. Nothing goes to a
Kelik server, and no other user shares your copy — every user who
wants Loyal 6GB downloads and runs it on their own PC.

## Troubleshooting

- **Test API cannot reach it** — llama-server is not running, or
  it is on a different port. Start step 3, keep the window open.
- **Model not found (404)** — the server alias must be `loyal`
  (`--alias loyal`), or set that exact name in Settings → Model name.
- **Out of memory / very slow** — lower `--ctx-size` (try 8192),
  or `--gpu-layers 0` if GPU memory is small; close heavy apps.
- **Model fails to load** — you are probably using a stock
  llama.cpp. Rebuild with Loyal's patch (step 2).
- **Answers repeat or mangle exact names/code** — the maker advises
  lowering the presence penalty toward 0 in the start command.

## Licence credit

Loyal 6GB © LoyalAI, Apache License 2.0, built on Qwen3.8-27B by
the Qwen team, Apache License 2.0. Kelik only connects to a copy
you run yourself; Kelik does not redistribute the model.
