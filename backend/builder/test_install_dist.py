"""deploy/install-dist.sh puts a new frontend in place of the one being served."""
import os
import shutil
import subprocess
import tarfile
import time
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[2] / 'deploy' / 'install-dist.sh'
DAY = 24 * 60 * 60

pytestmark = pytest.mark.skipif(shutil.which('bash') is None, reason='needs bash')


def _write(folder, files):
    """`files`: path -> (words, how many days old)."""
    for path, (words, days) in files.items():
        file = folder / path
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(words)
        then = time.time() - days * DAY
        os.utime(file, (then, then))


def _install(tmp_path, build):
    dist = tmp_path / 'dist-built-here'
    _write(dist, build)
    archive = tmp_path / 'dist.tgz'
    with tarfile.open(archive, 'w:gz') as tar:
        tar.add(dist, arcname='.')
    return subprocess.run(
        ['bash', str(SCRIPT), str(archive), str(tmp_path / 'web'), '14'],
        capture_output=True, text=True, timeout=30,
    )


def _served(web):
    return {str(file.relative_to(web)): file.read_text() for file in web.rglob('*') if file.is_file()}


def test_a_new_version_takes_over_and_the_parts_of_recent_ones_stay(tmp_path):
    web = tmp_path / 'web'
    _write(web, {
        'index.html': ('old page', 20),
        'assets/index-old.js': ('old script', 3),
        'assets/index-ancient.js': ('script of a tab nobody has open', 20),
        'assets/same.js': ('did not change', 20),
    })

    result = _install(tmp_path, {
        'index.html': ('new page', 0),
        'logo.png': ('logo', 0),
        'assets/index-new.js': ('new script', 0),
        'assets/same.js': ('did not change', 0),
        'assets/fonts/inter.woff2': ('font', 0),
    })

    assert result.returncode == 0, result.stderr
    assert _served(web) == {
        'index.html': 'new page',
        'logo.png': 'logo',
        'assets/index-old.js': 'old script',
        'assets/index-new.js': 'new script',
        # Its first copy is 20 days old, but the page still asks for it.
        'assets/same.js': 'did not change',
        'assets/fonts/inter.woff2': 'font',
    }
    assert not (tmp_path / 'web.new').exists()


def test_the_page_stays_the_old_one_until_every_part_it_names_is_there(tmp_path):
    web = tmp_path / 'web'
    _write(web, {
        'index.html': ('old page', 1),
        # Something in the way of a part of the new version: it cannot be put in place.
        'assets/index-new.js/in-the-way': ('', 1),
    })

    result = _install(tmp_path, {
        'index.html': ('new page', 0),
        'assets/index-new.js': ('new script', 0),
    })

    assert result.returncode != 0
    assert (web / 'index.html').read_text() == 'old page'


def test_an_archive_without_a_page_changes_nothing(tmp_path):
    web = tmp_path / 'web'
    _write(web, {'index.html': ('old page', 1), 'assets/index-old.js': ('old script', 1)})

    result = _install(tmp_path, {'assets/index-new.js': ('new script', 0)})

    assert result.returncode != 0
    assert _served(web) == {'index.html': 'old page', 'assets/index-old.js': 'old script'}
