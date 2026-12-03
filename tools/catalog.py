"""Local world references and collision-free namespaces for archive imports."""
import copy
import posixpath
from urllib.parse import unquote

REFERENCE_FIELDS = set('spawn axis lightPosition environment background material embeddedTexture bumpCalc sharer coords extentPoint startPoint extentScale startScale extentSpin startSpin start end farPortal target state valuePoint embeddedMovie rooms movieRef open close wait portal bottom top velocityPoint'.split())
REFERENCE_LISTS = set('children handlers actions attributes connections images'.split())


def resolve_world(reference, source, available):
    if not reference:
        return source
    value = unquote(reference).replace('\\', '/')
    while value.lower().startswith('rel:'):
        value = value[4:]
    if value.lower().startswith('home:'):
        value = value[5:].lstrip('/')
    elif ':' in value or value.startswith('/'):
        return None
    else:
        value = posixpath.join(posixpath.dirname(source), value)
    value = posixpath.normpath(value)
    if value == '..' or value.startswith('../'):
        return None
    lookup = {name.lower(): name for name in available}
    result = lookup.get(value.lower())
    if result is None and source.lower().startswith('extra/'):
        result = lookup.get(('Extra/' + value).lower())
    return result


def namespace_graph(graph, offset):
    result = copy.deepcopy(graph)
    known = set(result['objects'])
    ref = lambda value: value + offset if value in known else value
    for obj in result['objects'].values():
        obj['id'] += offset
        if obj['type'] in ('VelocityBehavior', 'RollBehavior') and isinstance(obj.get('direction'), int):
            obj['direction'] = ref(obj['direction'])
        for key in REFERENCE_FIELDS:
            if isinstance(obj.get(key), int) and not isinstance(obj[key], bool):
                obj[key] = ref(obj[key])
        for key in REFERENCE_LISTS:
            if key in obj:
                obj[key] = [ref(v) if isinstance(v, int) else v for v in obj[key]]
        if obj['type'] == 'Hashtable':
            obj['entries'] = [[ref(k) if isinstance(k, int) else k, ref(v)] for k, v in obj['entries']]
    result['objects'] = {obj['id']: obj for obj in result['objects'].values()}
    result['root'] += offset
    return result
