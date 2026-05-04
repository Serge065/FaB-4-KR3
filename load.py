import os
import pyperclip

ROOT_DIR = "."

EXCLUDE_DIRS = {"__pycache__", ".git", ".venv", "venv", "node_modules"}
EXCLUDE_FILES = {"__init__.py", "index.js", "index.css", "reportWebVitals.js", "setupTests.js", "config.js", "App.test.js"}

result = []

for root, dirs, files in os.walk(ROOT_DIR):
    dirs[:] = [d for d in dirs if d not in EXCLUDE_DIRS]

    for file in files:
        if not (file.endswith(".js") or file.endswith(".html") or file.endswith(".json") or file.endswith(".css")):
            continue
        if file in EXCLUDE_FILES:
            continue

        full_path = os.path.join(root, file)
        rel_path = os.path.relpath(full_path, ROOT_DIR)

        try:
            with open(full_path, "r", encoding="utf-8") as f:
                content = f.read()
        except Exception as e:
            content = f"# Ошибка чтения файла: {e}"

        result.append(f".\\{rel_path}\n\n{content}\n")

final_text = "\n".join(result)
pyperclip.copy(final_text)

print("Готово! Код скопирован в буфер обмена")