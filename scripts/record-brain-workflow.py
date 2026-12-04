#!/usr/bin/env python3
"""Record the public Brain walkthrough on an owned CI development node."""
import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import shutil
import subprocess

SAMPLE = '''---
type: decision
slug: launch-notes
title: Keep launch notes with the team
status: go
program: sample-launch
gate_slug: ""
decided_by: Demo team
decided_on: "2026-12-04"
---
Use a separate database for the launch project.

Why: Teammates can share project notes while personal notes stay private.
'''


def record(args):
    output = args.output.resolve()
    output.mkdir(mode=0o700, parents=True, exist_ok=False)
    binary = args.brain.resolve(strict=True)
    (output / 'decision.md').write_text(SAMPLE)
    operations = [
        ('brain-version', [str(binary), '--version'], None),
        ('lastdb-version', ['lastdb', '--version'], None),
        ('save', [str(binary), 'put', '--json'], SAMPLE),
        ('retrieve', [str(binary), 'get', 'launch-notes', '--type', 'decision',
                      '--field', 'title,body', '--json'], None),
    ]
    for label, command, data in operations:
        result = subprocess.run(command, input=data, text=True, capture_output=True,
                                timeout=90, check=False)
        (output / f'{label}.stdout').write_text(result.stdout)
        (output / f'{label}.stderr').write_text(result.stderr)
        if result.returncode:
            raise SystemExit(f'{label} failed with exit code {result.returncode}; inspect the recording artifact')
    (output / 'source.txt').write_text(
        f'Brain source: {args.brain_source}\n'
        f'Website recorder: {os.environ["GITHUB_SHA"]}\n'
        f'Recorded: {datetime.now(timezone.utc).isoformat()}\n'
        f'Run: https://github.com/{os.environ["GITHUB_REPOSITORY"]}/actions/runs/{os.environ["GITHUB_RUN_ID"]}\n')
    # Read only the public sample fields; never retain app configuration or credentials.
    value = json.loads((output / 'retrieve.stdout').read_text())
    print('Recorded Brain save and retrieve operations; public sample result:')
    print(json.dumps(value, ensure_ascii=False, indent=2))
    summary = os.environ.get('GITHUB_STEP_SUMMARY')
    if summary:
        with open(summary, 'a') as stream:
            stream.write('## Brain workflow recording\n\n')
            stream.write((output / 'source.txt').read_text() + '\n')
            stream.write((output / 'brain-version.stdout').read_text() + '\n')
            stream.write((output / 'lastdb-version.stdout').read_text() + '\n')
            stream.write('Save and retrieve both exited successfully on a generated node. '
                         'The recording uses public sample data only.\n')


def cleanup(args):
    runner = Path(os.environ['RUNNER_TEMP']).resolve(strict=True)
    root = args.root
    if root.is_symlink() or root.resolve(strict=True) != runner / 'ev-brain-workflow':
        raise SystemExit('Refusing cleanup outside the exact owned recording root')
    if root.stat().st_uid != os.getuid():
        raise SystemExit('Recording root has a different owner')
    shutil.rmtree(root)
    print('Removed owned source and recording files after node cleanup and artifact upload.')


def main():
    if os.environ.get('GITHUB_ACTIONS') != 'true':
        raise SystemExit('Run this recording in GitHub Actions, never against the primary')
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command', required=True)
    capture = commands.add_parser('record')
    capture.add_argument('--brain', type=Path, required=True)
    capture.add_argument('--brain-source', required=True)
    capture.add_argument('--output', type=Path, required=True)
    capture.set_defaults(action=record)
    remove = commands.add_parser('cleanup')
    remove.add_argument('--root', type=Path, required=True)
    remove.set_defaults(action=cleanup)
    args = parser.parse_args()
    args.action(args)


if __name__ == '__main__':
    main()
