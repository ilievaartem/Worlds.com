"""Convert the static RWX commands present in Ground Zero to triangle batches."""
import math
import shlex

IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]


def multiply(a, b):
    return [sum(a[k * 4 + row] * b[col * 4 + k] for k in range(4))
            for col in range(4) for row in range(4)]


def transform(m, v):
    return [sum(m[k * 4 + row] * v[k] for k in range(3)) + m[12 + row]
            for row in range(3)]


def convert_rwx(text, texture_resolver):
    matrix = IDENTITY[:]
    stack, clumps, vertices = [], [], []
    color, texture, opacity = [1, 1, 1], None, 1
    double_sided = False
    batches = {}
    unsupported = set()
    ignored = {"modelbegin", "modelend", "tag", "hints", "addhint", "lightsampling",
               "geometrysampling", "texturemodes", "ambient",
               "diffuse", "specular", "surface", "jointtransformbegin",
               "jointtransformend", "identityjoint"}
    for line_no, line in enumerate(text.splitlines(), 1):
        words = shlex.split(line, comments=True, posix=False)
        if not words:
            continue
        op, args = words[0].lower(), words[1:]
        if op == "clumpbegin":
            clumps.append((vertices, matrix[:], color[:], texture, opacity, double_sided))
            vertices = []
        elif op == "clumpend":
            if not clumps:
                raise ValueError(f"Unmatched ClumpEnd at line {line_no}")
            vertices, matrix, color, texture, opacity, double_sided = clumps.pop()
        elif op == "transformbegin":
            stack.append(matrix[:])
        elif op == "transformend":
            if not stack:
                raise ValueError(f"Unmatched TransformEnd at line {line_no}")
            matrix = stack.pop()
        elif op == "transform":
            values = list(map(float, args))
            if len(values) != 16 or not all(math.isfinite(v) for v in values):
                raise ValueError(f"Invalid transform at line {line_no}")
            matrix = multiply(matrix, values)
        elif op == "identity":
            matrix = IDENTITY[:]
        elif op in ('translate', 'scale', 'rotate'):
            values = list(map(float, args))
            if not all(math.isfinite(value) for value in values):
                raise ValueError(f'Invalid {op} at line {line_no}')
            operation = IDENTITY[:]
            if op == 'translate' and len(values) == 3:
                operation[12:15] = values
            elif op == 'scale' and len(values) in (1, 3):
                x, y, z = values * 3 if len(values) == 1 else values
                operation[0], operation[5], operation[10] = x, y, z
            elif op == 'rotate' and len(values) == 4:
                x, y, z, degrees = values
                length = math.sqrt(x*x + y*y + z*z)
                if length == 0:
                    raise ValueError(f'Zero RWX rotation axis at line {line_no}')
                x, y, z = x / length, y / length, z / length
                c, s = math.cos(math.radians(degrees)), math.sin(math.radians(degrees))
                t = 1 - c
                operation = [t*x*x+c, t*x*y+s*z, t*x*z-s*y, 0,
                             t*x*y-s*z, t*y*y+c, t*y*z+s*x, 0,
                             t*x*z+s*y, t*y*z-s*x, t*z*z+c, 0, 0, 0, 0, 1]
            else:
                raise ValueError(f'Invalid {op} parameters at line {line_no}')
            matrix = multiply(matrix, operation)
        elif op in ("vertex", "vertexext"):
            xyz = transform(matrix, list(map(float, args[:3])))
            uv = [0, 0]
            lower = [a.lower() for a in args]
            if "uv" in lower:
                i = lower.index("uv")
                uv = list(map(float, args[i + 1:i + 3]))
            vertices.append((xyz, uv))
        elif op == "color":
            color = list(map(float, args[:3]))
        elif op == "opacity":
            opacity = float(args[0])
        elif op == 'materialmodes':
            double_sided = 'double' in [a.lower() for a in args]
        elif op == "texture":
            name = args[0].strip('"') if args else "NULL"
            texture = None if name.lower() == "null" else texture_resolver(name)
        elif op in ("triangle", "quad", "polygon"):
            indices = list(map(int, args))
            if op == "polygon":
                indices = indices[1:indices[0] + 1]
            count = 3 if op == "triangle" else 4 if op == "quad" else len(indices)
            indices = indices[:count]
            if any(i < 1 or i > len(vertices) for i in indices):
                raise ValueError(f"Invalid vertex reference at line {line_no}")
            key = (texture, tuple(color), opacity, double_sided)
            batch = batches.setdefault(key, {"texture": texture, "color": color[:],
                                             "opacity": opacity, 'doubleSided': double_sided, "positions": [], "uvs": []})
            for j in range(1, len(indices) - 1):
                for i in (indices[0], indices[j], indices[j + 1]):
                    xyz, uv = vertices[i - 1]
                    batch["positions"].extend(xyz)
                    batch["uvs"].extend(uv)
        elif op not in ignored:
            unsupported.add(op)
    if clumps or stack:
        raise ValueError("Unclosed RWX transform or clump")
    return {"batches": list(batches.values()), "unsupportedCommands": sorted(unsupported)}
