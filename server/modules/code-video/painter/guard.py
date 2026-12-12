"""Checks a painter script written by the AI before Sunbee runs it (plan 2026-12-08-code-video-d, D1).

A painter script only paints: numpy, math, Pillow's drawing modules and the painter's own modules. Anything that could
reach outside the picture is refused by reading the script's syntax tree, before a line of it runs: other imports, the
builtins that open, run or look things up by name, any `__dunder__` attribute (the way out of a sandbox), file reading
and writing methods (`save`, `open`, numpy's file functions) and the modules a painter module itself imported
(`cartoon.os`). The runner also starts Python isolated (`-I`) and kills a script that paints too long.

    python guard.py --stdin [--local figures,people]   (source on stdin) → {"ok": bool, "problems": [...]}
    python guard.py --check <file> [--local ...]
"""
import ast
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))

# The painter's files a script may not import: Sunbee's runner, this guard, the tests, the font installer.
NOT_FOR_SCRIPTS = {'paint_runner', 'guard', 'guard_test', 'layers_test', 'sunbee_fonts', 'layers'}

STDLIB_OK = {'math', 'colorsys', 'functools', 'itertools'}
PIL_OK = {'Image', 'ImageDraw', 'ImageFilter', 'ImageChops', 'ImageOps', 'ImageEnhance', 'ImageColor', 'ImageFont'}

BANNED_NAMES = {
    'open', 'exec', 'eval', 'compile', '__import__', 'globals', 'locals', 'vars', 'input', 'breakpoint',
    'getattr', 'setattr', 'delattr', 'help', 'exit', 'quit', 'memoryview', '__builtins__', 'type', 'super',
}

# Methods and module attributes that read or write files, or reach the system.
BANNED_ATTRS = {
    'save', 'gif', 'open', 'truetype', 'tofile', 'fromfile', 'load', 'loadtxt', 'savetxt', 'savez', 'savez_compressed',
    'genfromtxt', 'memmap', 'ctypeslib', 'f2py', 'lib', 'testing', 'distutils', 'DataSource', 'show',
    # modules a painter module imported itself, reachable as `cartoon.os`
    'os', 'sys', 'glob', 'io', 'subprocess', 'shutil', 'pathlib', 'importlib', 'builtins', 'socket', 'ctypes',
    'tempfile', 'pickle', 'marshal', 'json', 'traceback', 'contextlib', 'types', 'string', 're', 'threading',
    'multiprocessing', 'signal', 'platform', 'urllib', 'http', 'webbrowser', 'code', 'inspect', 'gc',
}


def painter_modules():
    return {f[:-3] for f in os.listdir(HERE) if f.endswith('.py')} - NOT_FOR_SCRIPTS


def check(source, allowed_local=frozenset()):
    """The problems found in a painter script's source, each 'line N: …' (empty: it may run)."""
    try:
        tree = ast.parse(source)
    except SyntaxError as e:
        return [f'line {e.lineno or 0}: lỗi cú pháp: {e.msg}']
    allowed = STDLIB_OK | painter_modules() | set(allowed_local)
    problems = []

    def bad(node, why):
        problems.append(f'line {getattr(node, "lineno", 0)}: {why}')

    def module_ok(name):
        top = name.split('.')[0]
        if top == 'numpy':
            return not (set(name.split('.')[1:]) & BANNED_ATTRS)
        if top == 'PIL':
            rest = name.split('.')[1:]
            return all(part in PIL_OK for part in rest)
        return name in allowed

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                if not module_ok(alias.name):
                    bad(node, f'không được import {alias.name}')
        elif isinstance(node, ast.ImportFrom):
            name = node.module or ''
            if node.level or not module_ok(name):
                bad(node, f'không được import từ {name or "."}')
                continue
            for alias in node.names:
                if alias.name == '*':
                    bad(node, f'không được import * từ {name}')
                elif name == 'PIL' and alias.name not in PIL_OK:
                    bad(node, f'không được import PIL.{alias.name}')
                elif alias.name in BANNED_ATTRS or alias.name.startswith('__'):
                    bad(node, f'không được import {alias.name} từ {name}')
        elif isinstance(node, ast.Name):
            if node.id in BANNED_NAMES or node.id.startswith('__'):
                bad(node, f'không được dùng {node.id}')
        elif isinstance(node, ast.Attribute):
            if node.attr.startswith('__') or node.attr in BANNED_ATTRS:
                bad(node, f'không được dùng .{node.attr}')
        elif isinstance(node, ast.Constant) and isinstance(node.value, str):
            if '__' in node.value:
                bad(node, 'chuỗi có "__" (lối đọc thuộc tính ẩn)')
        elif isinstance(node, (ast.Global, ast.Nonlocal)):
            pass
    return problems


def _main(argv):
    local = set()
    if '--local' in argv:
        local = {n for n in argv[argv.index('--local') + 1].split(',') if n}
    if '--check' in argv:
        with open(argv[argv.index('--check') + 1], encoding='utf-8') as f:
            source = f.read()
    else:
        source = sys.stdin.buffer.read().decode('utf-8')
    found = check(source, local)
    # Bytes: an isolated Python (-I) ignores PYTHONIOENCODING, and Windows' console codec can't write Vietnamese.
    sys.stdout.buffer.write(json.dumps({'ok': not found, 'problems': found}, ensure_ascii=False).encode('utf-8'))


if __name__ == '__main__':
    _main(sys.argv)
