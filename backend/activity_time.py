"""Change a recording's time origin without changing elapsed time or the source file."""
import json
import re
import struct
from datetime import datetime, timedelta, timezone
from io import BytesIO

from fitparse import FitFile
from garmin_fit_sdk import Profile
from garmin_fit_sdk.crc_calculator import CrcCalculator
from lxml import etree

from fit_import import iso, read_fit_bytes
from whoop_sync import local_zone

START = re.compile(r'\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.0{1,6})?)?(?:Z|[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00))?')
FIT_EPOCH = datetime(1989, 12, 31)
EXPORT_TYPES = ('.fit', '.fit.gz', '.gpx', '.tcx')


def default_title(sport, day):
    name = {'ride': 'Radfahren', 'run': 'Laufen', 'swim': 'Schwimmen', 'multisport': 'Multisport'}.get(sport, sport)
    return f'{name} · {day:%d.%m.%Y}'


def clock_jump(details, records):
    """Offer a separate repair only for one unmistakable forward gap within a session."""
    elapsed = details.get('elapsedSeconds')
    if not elapsed or len(details.get('sessions', [])) != 1 or details.get('clockJump'):
        return None
    times = [r['time'] for r in records if r.get('time') is not None]
    if len(times) < 2:
        return None
    excess = round(times[-1] - elapsed)
    if excess < max(3600, elapsed):
        return None
    for before, after in zip(times, times[1:]):
        if 0 < after - before - excess <= 30:
            return {'threshold': int((before + after) / 2), 'seconds': excess}
    return None


def change_start(activity, value, repair=False):
    details = json.loads(activity.fit_details or '{}')
    if not isinstance(value, str) or not START.fullmatch(value):
        raise ValueError
    start = datetime.fromisoformat(value.replace('Z', '+00:00'))
    if details:
        if start.tzinfo is None:
            raise ValueError
        start = start.astimezone(timezone.utc).replace(tzinfo=None)
        if not 0x10000000 <= (start - FIT_EPOCH).total_seconds() < 0xffffffff - (details.get('elapsedSeconds') or 0):
            raise ValueError
    elif start.tzinfo:
        # Legacy manual and XML activities use local wall time throughout the app.
        start = start.astimezone(local_zone()).replace(tzinfo=None)
    if not 1 < start.year < 9999:
        raise ValueError
    delta = start - activity.date
    if not delta and not repair:
        return
    if repair and not details:
        raise ValueError
    if details:
        details.setdefault('originalStartTime', iso(activity.date))
        records = json.loads(activity.time_series or '[]')
        jump = clock_jump(details, records) if repair else None
        if repair:
            if not jump:
                raise ValueError
            details['clockJump'] = jump
        for rows, key in ((records, 'timestamp'), (details.get('sessions', []), 'startTime'),
                          (details.get('laps', []), 'startTime')):
            for row in rows:
                if row.get(key):
                    stamp = datetime.fromisoformat(row[key].replace('Z', '+00:00')).astimezone(timezone.utc)
                    if jump and (stamp.replace(tzinfo=None) - activity.date).total_seconds() >= jump['threshold']:
                        stamp -= timedelta(seconds=jump['seconds'])
                        if key == 'timestamp':
                            row['time'] -= jump['seconds']
                    row[key] = iso(stamp + delta)
        old_day = activity.date.replace(tzinfo=timezone.utc).astimezone(local_zone())
        if activity.title in (default_title(activity.sport, activity.date), default_title(activity.sport, old_day)):
            activity.title = default_title(activity.sport, start.replace(tzinfo=timezone.utc).astimezone(local_zone()))
        activity.fit_details = json.dumps(details)
        activity.time_series = json.dumps(records)
    activity.date = start
    activity.analytics_cache = activity.effort_cache = None


def shift_fit(content, shift):
    """Patch only date fields, preserving even unknown messages and developer data.

    fitparse yields each message just after reading its payload. Walk the wire
    definitions, not the expanded fields (which can include derived values).
    """
    output = bytearray(content)
    if len(content) < 14 or content[0] + struct.unpack_from('<I', content, 4)[0] + 2 != len(content):
        raise ValueError('Nur einzelne, vollständige FIT-Dateien können verschoben werden.')
    stream = BytesIO(content)
    for message in FitFile(stream, check_crc=True).get_messages():
        definition = message.def_mesg
        fields = definition.field_defs
        offset = stream.tell() - sum(f.size for f in fields + definition.dev_field_defs)
        if message.header.time_offset is not None:
            # The compressed header stores the low five bits of the absolute timestamp.
            output[offset - 1] = (output[offset - 1] & 0xe0) | (shift(message.get_raw_value('timestamp')) & 31)
        profile = Profile['messages'].get(message.mesg_num, {}).get('fields', {})
        for field in fields:
            kind = profile.get(field.def_num, {}).get('type')
            if field.size == 4 and (field.def_num == 253 or kind in ('date_time', 'local_date_time')):
                fmt = definition.endian + 'I'
                raw = struct.unpack_from(fmt, content, offset)[0]
                # FIT reserves low values for relative times and all-ones for missing data.
                if 0x10000000 <= raw < 0xffffffff:
                    changed = shift(raw)
                    if not 0x10000000 <= changed < 0xffffffff:
                        raise ValueError('Zeitstempel außerhalb des FIT-Bereichs.')
                    struct.pack_into(fmt, output, offset, changed)
            offset += field.size
    struct.pack_into('<H', output, len(output) - 2, CrcCalculator.calculate_crc(output, 0, len(output) - 2))
    return bytes(output)


def xml_export(content, start, extension):
    root = etree.fromstring(content, etree.XMLParser(resolve_entities=False, no_network=True))
    point, key = ('trkpt', 'time') if extension == '.gpx' else ('Trackpoint', 'Time')
    first = root.find(f'.//{{*}}{point}/{{*}}{key}')
    if first is None or not first.text:
        raise ValueError('Keine Zeitstempel in der Aufzeichnung.')
    original = datetime.fromisoformat(first.text.strip().replace('Z', '+00:00'))
    target = start.replace(tzinfo=local_zone()).astimezone(original.tzinfo) if original.tzinfo else start
    delta = target - original

    def shifted(value):
        return (datetime.fromisoformat(value.strip().replace('Z', '+00:00')) + delta).isoformat().replace('+00:00', 'Z')

    for node in root.iter(etree.Element):
        name = etree.QName(node).localname
        if name in ('time', 'Time', 'Id') and node.text and re.match(r'^\s*\d{4}-', node.text):
            node.text = shifted(node.text)
        if 'StartTime' in node.attrib:
            node.set('StartTime', shifted(node.get('StartTime')))
    return etree.tostring(root, encoding='UTF-8', xml_declaration=True)


def recording_export(activity, path):
    content = read_fit_bytes(path)
    if activity.source_type in ('.gpx', '.tcx'):
        return xml_export(content, activity.date, activity.source_type), activity.source_type
    details = json.loads(activity.fit_details or '{}')
    if activity.source_type not in ('.fit', '.fit.gz') or not details:
        raise ValueError('Diese Aktivität hat keine exportierbare Aufzeichnung.')
    original = details.get('originalStartTime')
    if original:
        origin = datetime.fromisoformat(original.replace('Z', '+00:00')).replace(tzinfo=None)
        delta = int((activity.date - origin).total_seconds())
        jump = details.get('clockJump')
        base = (origin - FIT_EPOCH).total_seconds()

        def shift(stamp):
            if jump and stamp - base >= jump['threshold']:
                stamp -= jump['seconds']
            return stamp + delta

        content = shift_fit(content, shift)
    return content, '.fit'
