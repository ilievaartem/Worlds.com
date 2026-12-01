"""Read-only subset of Worlds PERSISTER, independently implemented in Python.

No original Java/native code is loaded. Unknown layouts fail with byte offsets
instead of guessing object boundaries. Object IDs remain references in JSON.
"""
import struct


class FormatError(ValueError):
    pass


class Persister:
    def __init__(self, data: bytes):
        self.data, self.pos = data, 0
        self.classes, self.objects, self.versions = {}, {}, {}
        self.stack = []
        if self.string() != "PERSISTER Worlds, Inc.":
            raise FormatError("Not a Worlds PERSISTER stream")
        self.version = self.i()
        if not 2 <= self.version <= 7:
            raise FormatError(f"Unsupported stream version {self.version}")

    def fail(self, message):
        raise FormatError(f"{message} at byte {self.pos}; {' > '.join(self.stack)}")

    def take(self, size):
        if size < 0 or self.pos + size > len(self.data):
            self.fail(f"Truncated read of {size} bytes")
        value = self.data[self.pos:self.pos + size]
        self.pos += size
        return value

    def i(self):
        return struct.unpack(">i", self.take(4))[0]

    def f(self):
        return struct.unpack(">f", self.take(4))[0]

    def b(self):
        value = self.take(1)[0]
        if value not in (0, 1):
            self.fail(f"Invalid boolean {value}")
        return bool(value)

    def string(self):
        if self.b():
            return None
        length = struct.unpack(">H", self.take(2))[0]
        # Java modified UTF-8 encodes NUL with C0 80 and supplementary
        # characters as surrogate pairs. Preserve both correctly.
        raw = self.take(length).replace(b"\xc0\x80", b"\x00")
        return raw.decode("utf-8", "surrogatepass").encode("utf-16", "surrogatepass").decode("utf-16")

    def ver(self, name, allowed):
        if name not in self.versions:
            self.versions[name] = self.i()
        v = self.versions[name]
        if v not in allowed:
            self.fail(f"Unsupported {name} layout {v}")
        return v

    def count(self):
        n = self.i()
        if not 0 <= n <= 100_000:
            self.fail(f"Invalid collection size {n}")
        return n

    def klass(self):
        key = self.i()
        if key not in self.classes:
            self.classes[key] = self.string()
        return self.classes[key]

    def obj(self, state=True):
        key = self.i()
        if key in self.objects:
            return key
        name = self.klass().rsplit(".", 1)[-1]
        value = {"id": key, "type": name}
        self.objects[key] = value
        if state:
            self.stack.append(name)
            self.read(name, value)
            self.stack.pop()
        return key

    def maybe(self):
        return None if self.b() else self.obj()

    def vector(self):
        return [self.obj() for _ in range(self.count())]

    def optional_vector(self):
        return self.vector() if self.b() else []

    def fields(self, out, fields, reader):
        for key in fields.split():
            out[key] = reader()

    def read(self, name, o):
        if name == "SuperRoot":
            v = self.ver(name, (0, 1, 2))
            o["name"] = self.string()
            if v == 1:
                self.maybe()
        elif name == "Transform":
            v = self.ver(name, (0, 1, 2))
            if v >= 1:
                self.read("SuperRoot", o)
            o["scale"] = [self.f() for _ in range(3)] if v == 2 else [self.f()] * 3
            o["matrix"] = [self.f() for _ in range(16)]
        elif name == "WObject":
            v = self.ver(name, range(11))
            self.read("Transform", o)
            o["flags"] = self.i()
            if v <= 1:
                self.maybe()
            o["children"] = self.optional_vector()
            o["handlers"] = self.optional_vector()
            o["actions"] = self.optional_vector() if v >= 1 else []
            if v in (3, 4):
                self.obj()
            elif v >= 5:
                o["bumpCalc"] = self.maybe()
            if v >= 4:
                o["sharer"] = self.maybe()
            if v == 6 or v >= 9:
                o["tooltip"] = self.string()
            if v >= 10:
                o["mouseOver"] = self.b()
        elif name == "World":
            v = self.ver(name, range(4, 14))
            self.read("SuperRoot", o)
            self.fields(o, "defaultRoom server", self.string)
            if v >= 5:
                o["timeout"] = self.i()
            if v >= 6:
                o["multiuser"] = self.b()
            if v >= 10:
                self.b()
            if v >= 11:
                self.b()
            if v >= 12:
                self.b(); self.i(); self.i(); self.string()
            if v >= 13:
                self.b(); self.b(); self.string(); self.string()
            ref = self.obj(False)
            o["rooms"] = ref
            self.read("Hashtable", self.objects[ref])
            if v == 4:
                o["timeout"] = self.i()
        elif name == "Hashtable":
            self.ver(name, (0,))
            entries = []
            for _ in range(self.count()):
                key = self.string() if self.b() else self.obj()
                entries.append([key, self.obj()])
            o["entries"] = entries
        elif name in ("Room", "WrStaircase", "WrRamp"):
            if name in ("WrStaircase", "WrRamp"):
                self.read("Room", o)
                o["stairSlope"] = self.f()
                return
            v = self.ver(name, (4, 5, 6, 7))
            self.read("WObject", o)
            o["sky"] = self.i() if self.b() else None
            o["ground"] = self.i() if self.b() else None
            self.fields(o, "spawn axis", self.obj)
            o["angle"] = self.f()
            if v >= 5:
                o["lightPosition"] = self.obj()
                o["lightColor"] = self.i()
            self.fields(o, "environment background", self.obj)
            if v >= 6:
                self.string(); self.i()
            if v >= 7:
                self.b()
        elif name == "RoomEnvironment":
            v = self.ver(name, (0, 1))
            self.read("WObject", o)
            if v == 0:
                self.obj()
        elif name == "Point3":
            self.ver(name, (0,))
            o["xyz"] = [self.f(), self.f(), self.f()]
        elif name == "Material":
            v = self.ver(name, (2, 3, 4))
            self.read("SuperRoot", o)
            self.fields(o, "ambient diffuse specular opacity", self.f)
            if v >= 4:
                self.fields(o, "smooth filter", self.b)
            o["color"] = [self.i(), self.i(), self.i()]
            o["texture"] = self.string()
            if v >= 3:
                self.b()
            if o["texture"] is None:
                o["embeddedTexture"] = self.maybe()
        elif name == "Surface":
            v = self.ver(name, (0, 1))
            self.read("WObject", o)
            o["material"] = self.obj() if v == 1 else self.maybe()
        elif name == "WearWall":
            v = self.ver(name, (0, 1, 2))
            self.read("Rect", o)
            if v < 2:
                self.string()
            if v == 0:
                self.string()
        elif name == "WearAction":
            v = self.ver(name, (0, 1))
            self.read("Action", o)
            if v == 0:
                self.i(); self.i(); self.i()
            self.fields(o, "wearValue limb", self.string)
        elif name == "NotifyScriptAction":
            self.ver(name, (1,))
            self.read("Action", o)
            o["scriptMessage"] = self.string()
        elif name == "SetPoint3Action":
            self.ver(name, (1,))
            self.read("SlidePropertyAction", o)
            o["valuePoint"] = self.maybe()
        elif name == "Polygon":
            self.ver(name, (0,))
            self.read("Surface", o)
            o["vertices"] = [self.f() for _ in range(self.count())]
            if len(o["vertices"]) % 5:
                self.fail("Invalid Polygon vertex stride")
        elif name == "WebPageWall":
            v = self.ver(name, (1, 2, 3))
            self.read("Rect", o)
            self.fields(o, "destination pageTexture", self.string)
            self.i(); self.i(); self.b(); self.b()
            self.i(); self.i(); self.i(); self.b(); self.b()
            if v >= 2:
                self.string()
            if v >= 3:
                self.string()
        elif name == "Hologram":
            v = self.ver(name, (2, 3, 4, 5, 6))
            if v >= 5:
                o["scaleDistance"] = self.f()
            self.read("Surface", o)
            o["movie"] = self.string()
            if o["movie"] is None:
                if self.b():
                    o["embeddedMovie"] = self.obj()
                elif v >= 3 and self.b():
                    o["images"] = self.vector()
        elif name == "Camera":
            v = self.ver(name, (0, 1, 2))
            self.read("WObject", o)
            if v == 1:
                self.f(); self.obj(); self.obj()
        elif name == "MontyDoor":
            self.ver(name, (0,))
            self.read("Portal", o)
            o["setsAvatar"] = self.b()
            self.fields(o, "avatarUrl description viewUrl viewName", self.string)
        elif name == "AnimatingDoor":
            self.ver(name, (0,))
            self.read('Portal', o)
            o['frames'] = self.string()
            o['perFrame'] = self.f()
            self.fields(o, 'start end', self.obj)
            self.fields(o, 'openSound closeSound', self.string)
        elif name == "TwoWayPortal":
            self.ver(name, (0,))
            self.read("Portal", o)
        elif name == "Rect":
            v = self.ver(name, (2, 3, 4))
            self.read("Surface", o)
            self.fields(o, "u v", self.f)
            if v >= 3:
                self.fields(o, "uOff vOff", self.f)
            if v >= 4:
                self.b()
        elif name == "RectPatch":
            v = self.ver(name, (0, 1, 2))
            self.read("WObject", o)
            self.fields(o, "xDim yDim", self.f)
            o["heights"] = [self.f() for _ in range(4)]
            if v >= 1:
                self.fields(o, "xTile xTileOffset yTile yTileOffset", self.f)
                o["material"] = self.maybe()
            if v == 1:
                for _ in range(4):
                    self.maybe()
        elif name == "Portal":
            v = self.ver(name, (6, 7, 8, 9))
            if v < 8:
                self.read("WObject", o)
                if self.b():
                    o["flags"] |= 4
                o["farPortalName"] = self.string()
                o["farPortal"] = self.maybe()
                self.fields(o, "farWorld farRoom", self.string)
                o["farPosition"] = [self.f() for _ in range(3)]
                o["farAngle"] = self.f()
                cover, download = self.maybe(), self.maybe()
                o["material"] = cover if cover is not None else download
                o["farSideIsPortal"] = self.b()
                return
            self.read("Rect", o)
            o["farSideIsPortal"] = self.b()
            if v >= 9:
                self.b()
            o["farPortalName"] = self.string()
            o["farPortal"] = self.maybe()
            self.fields(o, "farWorld farRoom", self.string)
            o["farPosition"] = [self.f() for _ in range(3)]
            o["farAngle"] = self.f()
        elif name in ("Shape", "PosableShape"):
            if name == "PosableShape":
                v = self.ver(name, (0, 1))
                if v == 1:
                    self.b()
                self.read("Shape", o)
            else:
                self.ver(name, (0, 1))
                self.read("WObject", o)
                o["url"] = self.string()
        elif name == "Action":
            v = self.ver(name, (0, 1, 2, 3, 4))
            if v == 4:
                o["menuLabel"] = self.string()
            if v >= 2:
                self.read("SuperRoot", o)
                if v == 2:
                    self.i()
            elif v == 1:
                self.i(); o["name"] = self.string()
        elif name == "Sensor":
            v = self.ver(name, (0, 1, 2))
            if v >= 1:
                self.read("SuperRoot", o)
            o["actions"] = self.vector()
        elif name in ("BumpSensor", "SameRoomSensor", "StartupSensor", "ClickSensor", "ProximitySensor"):
            if name == "SameRoomSensor":
                self.read("Sensor", o)
                if self.versions["Sensor"] >= 2:
                    self.ver(name, (0,))
                return
            v = self.ver(name, (0, 1, 2)) if name != "BumpSensor" else 0
            self.read("Sensor", o)
            if name == "ClickSensor":
                o["keyToCheck"] = self.i()
                if v >= 1:
                    o["waitForUp"] = self.b()
                if v >= 2:
                    self.string()
            elif name == "ProximitySensor":
                self.fields(o, "triggerIn triggerOut", self.b)
                if v >= 2:
                    o["silentTeleport"] = self.b()
                self.fields(o, "start end", self.obj)
        elif name == "RPAction":
            self.read("Action", o)
        elif name == "DiffRoomSensor":
            self.ver(name, (0,))
            self.read("Sensor", o)
        elif name == "SetPropertyAction":
            v = self.ver(name, (1, 2, 3, 4))
            self.read("Action", o)
            o["target"] = self.obj() if v == 1 else self.maybe()
            if v >= 4:
                self.fields(o, "targetRoom targetName", self.string)
            o["property"] = self.string()
            if v >= 3:
                o["parameter"] = self.string()
        elif name in ("SetStringAction", "SetBooleanAction", "SetFloatAction"):
            v = self.ver(name, (1, 2) if name == "SetFloatAction" else (1,))
            self.read("SetPropertyAction", o) if v == 1 else self.read("SlidePropertyAction", o)
            o["value"] = self.f() if name == "SetFloatAction" else (self.b() if name == "SetBooleanAction" else self.string())
        elif name == "SlidePropertyAction":
            self.ver(name, (1,))
            self.read("SetPropertyAction", o)
            o["duration"] = self.f()
        elif name == "CDPlayerAction":
            v = self.ver(name, (1, 2))
            self.read("Action", o)
            self.fields(o, "artist title hash", self.string)
            self.i(); self.i()
            if v >= 2:
                self.b()
        elif name == "AdvancingAction":
            v = self.ver(name, (0, 1))
            self.read("Action", o)
            o["actions"] = self.vector()
            o["nextAction"] = self.i()
            if v >= 1:
                o["singleTrigger"] = self.b()
        elif name == "DPAction":
            v = self.ver(name, (0, 1, 2))
            self.read("Action", o)
            self.fields(o, "loadDistance unloadDistance", self.i)
            o["state"] = self.maybe() if v >= 2 else self.obj()
            if v == 0:
                self.i()
        elif name == "DPState":
            self.ver(name, (0,))
            self.read("SuperRoot", o)
            o["connections"] = self.vector()
            o["distance"] = self.i()
        elif name == "Sound":
            v = self.ver(name, range(8))
            if v >= 5:
                o["playAfterLoading"] = self.b()
            if v >= 4:
                self.fields(o, "doorMovement panning attenuate", self.b)
            if v >= 3:
                o["hopcount"] = self.i()
            if v >= 2:
                self.read("Action", o)
            o["sound"] = self.string()
            if v >= 1:
                self.fields(o, "volume stopDistance", self.f)
                o["repeat"] = self.i()
            o["continuous"] = self.b() if v >= 7 else o.get("repeat", 1) < 0
            if v < 6:
                o["continuous"] = False
        elif name == "OpenURLAction":
            self.ver(name, (0,))
            self.read("Action", o)
            o["destination"] = self.string()
            self.i(); self.i(); self.b(); self.b()
        elif name == "AnimateAction":
            v = self.ver(name, (1, 2, 3))
            self.read("Action", o)
            if v >= 3:
                o["infinite"] = self.b()
            o["cycleTime"] = self.i() if v >= 2 else self.f()
            o["cycles"] = self.i()
            o["frames"] = self.string()
            if v < 3:
                o["infinite"] = o["cycles"] == 0
        elif name == "MoveAction":
            v = self.ver(name, range(2, 7))
            self.read("Action", o)
            if v >= 6:
                o["infinite"] = self.b()
            self.fields(o, "cycleTime cycles", self.i)
            if v < 6:
                o["infinite"] = o["cycles"] == 0
            self.fields(o, "extentPoint startPoint extentScale startScale extentSpin startSpin", self.obj)
            self.fields(o, "extentRotation startRotation", self.f)
            if v == 2 or v >= 5:
                o["killOthers"] = self.b()
        elif name in ("PosableAction", "PrintAction", "TalkAction"):
            self.ver(name, (0,))
            self.read("Action", o)
            o["action"] = self.string()
        elif name == "SequenceAction":
            v = self.ver(name, (0, 1, 2))
            self.read("Action", o)
            if v >= 2:
                o["infinite"] = self.b()
            o["actions"] = self.vector()
            o["loopCount"] = self.i()
            if v < 2:
                o["infinite"] = o["loopCount"] < 0
                o["loopCount"] = abs(o["loopCount"])
            if v == 0:
                self.b()
        elif name == "SetVisibleBumpableAction":
            v = self.ver(name, (0, 1))
            if v == 1:
                self.read("Action", o)
            self.fields(o, "targetBumpable targetVisible", self.b)
        elif name == "WaitAction":
            v = self.ver(name, (0, 1, 2))
            self.read("Action", o)
            o["duration"] = self.i() if v == 0 else self.f()
            if v == 1:
                self.take(8)
        elif name == "TeleportAction":
            v = self.ver(name, (1, 2, 3))
            self.read("Action", o)
            o["coords"] = self.obj()
            o["angle"] = self.f()
            o["axis"] = self.obj()
            self.fields(o, "room world", self.string)
            o["defaultCoordinates"] = self.b()
            if v >= 3:
                self.string()
        elif name == "DialogAction":
            self.ver(name, (0,))
            self.read("Action", o)
            self.b(); self.b()
        elif name == "SendURLAction":
            v = self.ver(name, range(3, 10))
            self.read("DialogAction" if v >= 6 else "Action", o)
            if v == 3:
                self.b()
            if v >= 6:
                self.string()
            o["destination"] = self.string()
            if v >= 7:
                self.string(); self.string()
            if v >= 5:
                self.b()
                self.string() if v >= 9 else self.b()
        elif name == "SelectAvatarAction":
            v = self.ver(name, (0, 1, 2, 3, 4))
            self.read("DialogAction" if v >= 3 else "Action", o)
            o["world"] = self.string()
            if v == 4:
                self.string()
            if v in (1, 2):
                self.b()
            if v == 2:
                self.b()
        elif name == "BuildStairs":
            self.b(); self.string()
            for _ in range(6):
                self.f()
            self.i()
        elif name == "SpinBehavior":
            self.ver(name, (0,))
            self.fields(o, "cycleTime ax ay az", self.f)
        elif name == "Sharer":
            v = self.ver(name, (0, 1, 2))
            if v == 2:
                self.read("SuperRoot", o)
            else:
                o["name"] = self.string()
            o["attributes"] = [self.string() for _ in range(self.count())] if v == 0 else self.vector()
        elif name == "StringTexture":
            self.ver(name, (0,))
            self.ver("Texture", (0,))
            self.fields(o, "text font", self.string)
            self.fields(o, "size foreground background", self.i)
        elif name == "Billboard":
            v = self.ver(name, range(4))
            self.read("Attribute", o)
            self.string(); self.string(); self.i(); self.i(); self.b()
            if v >= 1:
                self.b()
            if v >= 2:
                self.i(); self.i(); self.i(); self.b()
            if v >= 3:
                self.b()
        elif name == "Attribute":
            v = self.ver(name, range(6))
            if v == 5:
                self.read("Sensor", o)
            elif v >= 3:
                self.read("SuperRoot", o)
            self.i()
            if v == 0:
                self.b()
            self.i()
            if v >= 2:
                self.i()
            if v >= 4:
                self.i()
        else:
            self.fail(f"Unsupported class {name}")

    def parse(self):
        root = self.obj()
        if self.string() != "END PERSISTER":
            self.fail("Missing PERSISTER trailer")
        if self.pos != len(self.data):
            self.fail(f"Unconsumed bytes: {len(self.data) - self.pos}")
        return {"root": root, "objects": self.objects, "versions": self.versions}
