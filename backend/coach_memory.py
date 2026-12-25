"""Single-athlete Markdown notebook. The file is the source of truth, including manual edits."""
import hashlib
import os
from pathlib import Path
import tempfile
from threading import RLock

from coach_domain import CoachError

DEFAULT = '# Coach-Gedächtnis · Training Plēnum\n'
LOCK = RLock()
MAX_BYTES = 56 * 1024


def revision(content):
    return hashlib.sha256(content.encode('utf-8')).hexdigest()[:20]


def memory_path(db):
    folder = os.environ.get('TRAINHUB_COACH_DATA_DIR')
    if not folder:
        database = db.engine.url.database
        if db.engine.dialect.name == 'sqlite' and database and database != ':memory:':
            folder = Path(database).parent
        else:
            folder = Path(__file__).parent / 'data'
    return Path(folder) / 'coach-memory.md'


def read_memory(db):
    path = memory_path(db)
    try:
        content = path.read_text(encoding='utf-8')
    except FileNotFoundError:
        content = DEFAULT
    except (OSError, UnicodeError):
        raise CoachError('Coach-Gedächtnis nicht lesbar. Dateirechte und UTF-8 prüfen.') from None
    return {'markdown': content, 'revision': revision(content), 'file': path.name}


def write_memory(db, content, expected):
    with LOCK:
        if read_memory(db)['revision'] != expected:
            raise CoachError('Das Gedächtnis wurde geändert. Bitte neu laden.')
        if len(content.encode('utf-8')) > MAX_BYTES or '\x00' in content:
            raise CoachError('Bitte das Gedächtnis auf maximal 56 KB Text kürzen.')
        path = memory_path(db)
        tmp = None
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            with tempfile.NamedTemporaryFile('w', encoding='utf-8', dir=path.parent, delete=False) as out:
                tmp = out.name
                out.write(content)
                out.flush()
                os.fsync(out.fileno())
            os.replace(tmp, path)
        except OSError:
            if tmp:
                Path(tmp).unlink(missing_ok=True)
            raise CoachError('Coach-Gedächtnis konnte nicht gespeichert werden. Schreibrechte prüfen.') from None
        return read_memory(db)


def append_observations(db, week, observations):
    with LOCK:
        memory = read_memory(db)
        content = memory['markdown']
        for item in observations:
            finding, evidence = (' '.join(item[k].split()) for k in ('finding', 'evidence'))
            if not finding or not evidence:
                raise CoachError('Erkenntnis und Beleg sind erforderlich.')
            tag = f"[{item['category']}] " if item.get('category') else ''
            line = f"- **{week}** · {tag}{finding} — {evidence} (Sicherheit {item['confidence']})"
            if line not in content.splitlines():
                content = content.rstrip() + '\n' + line + '\n'
        if memory['markdown'] == content and memory_path(db).is_file():
            return memory
        return write_memory(db, content, memory['revision'])
