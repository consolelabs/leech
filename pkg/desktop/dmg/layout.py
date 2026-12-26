"""Writes the .DS_Store that tells Finder how the disk's window looks.

usage: layout.py VOLUME APP_NAME

Finder is never asked to do anything, so no permission question comes up.
"""
import os
import plistlib
import struct
import subprocess
import sys

WIDTH, HEIGHT = 640, 400
TITLE_BAR = 32
ICON = 104
# Middles of the icons. draw.py leaves room for them.
APP, FOLDER = (150, 190), (452, 178)
PICTURE = (".background", "background.png")
MAC_EPOCH = 2082844800
COCOA_EPOCH = 978307200


def alias(volume, name, born):
    """An alias record: what Finder reads the background picture from."""
    folder, picture = PICTURE
    path = os.path.join(volume, folder, picture)
    at = os.stat(path)
    folder_id = os.stat(os.path.dirname(path)).st_ino
    made, volume_made = int(at.st_birthtime) + MAC_EPOCH, born + MAC_EPOCH

    def tag(kind, data):
        return struct.pack(">hh", kind, len(data)) + data + b"\0" * (len(data) & 1)

    def wide(text):
        return struct.pack(">h", len(text)) + text.encode("utf-16-be")

    body = struct.pack(
        ">h28pI2shI64pII4s4shhI2s10s", 0, name.encode(), volume_made, b"H+", 0, folder_id, picture.encode(),
        at.st_ino, made, b"\0" * 4, b"\0" * 4, -1, -1, 0, b"\0\0", b"\0" * 10)
    body += tag(0, folder.encode())
    body += tag(16, struct.pack(">Q", volume_made << 16)) + tag(17, struct.pack(">Q", made << 16))
    body += tag(1, struct.pack(">I", folder_id))
    body += tag(2, ("%s:%s:\0%s" % (name, folder, picture)).encode())
    body += tag(14, wide(picture)) + tag(15, wide(name))
    body += tag(18, ("/%s/%s" % PICTURE).encode()) + tag(19, ("/Volumes/" + name).encode())
    body += struct.pack(">hh", -1, 0)
    return struct.pack(">4shh", b"\0" * 4, len(body) + 8, 2) + body


def bookmark(volume, name, born, uuid):
    """The newer form of the same thing."""
    folder, picture = PICTURE
    path = os.path.join(volume, folder, picture)
    at, disk = os.stat(path), os.statvfs(volume)
    data = bytearray(4)

    def put(kind, value):
        start = len(data)
        data.extend(struct.pack("<II", len(value), kind) + value + b"\0" * (-len(value) % 4))
        return start

    def text(value, kind=0x101):
        return put(kind, value.encode())

    def number(value):
        return put(0x304, struct.pack("<q", value))

    def many(items):
        return put(0x601, struct.pack("<%dI" % len(items), *items))

    def date(unix):
        return put(0x400, struct.pack(">d", unix - COCOA_EPOCH))

    persistent_ids = 1 << 32
    items = {
        0x1004: many([text(folder), text(picture)]),
        0x1005: many([number(os.stat(os.path.dirname(path)).st_ino), number(at.st_ino)]),
        0x1010: put(0x201, struct.pack("<QQQ", 1, 0x0F, 0)),
        0x1040: date(int(at.st_birthtime)),
        0x2002: text("/Volumes/" + name),
        0x2005: text("file:///Volumes/" + name + "/", 0x901),
        0x2010: text(name),
        0x2011: text(uuid),
        0x2012: number(disk.f_blocks * disk.f_frsize),
        0x2013: date(born),
        0x2020: put(0x201, struct.pack("<QQQ", 0x81 | persistent_ids, 0x13EF | persistent_ids, 0)),
        0x2030: put(0x500, b""),
        0xC001: number(0),
        0xC011: text("unknown"),
        0xC012: number(99),
        0xD001: put(0x501, b""),
        0xD010: number(512),
    }
    contents = len(data)
    data[:4] = struct.pack("<I", contents)
    rows = b"".join(struct.pack("<III", key, items[key], 0) for key in sorted(items))
    data.extend(struct.pack("<IIIII", len(rows) + 12, 0xFFFFFFFE, 1, 0, len(items)) + rows)
    return struct.pack("<4sIIIQQQQ", b"book", len(data) + 48, 0x10040000, 48, 0, 0, 0, 0) + bytes(data)


def store(records):
    """The whole file: a header, a list of blocks, and one block with every record in it."""
    leaf = struct.pack(">II", 0, len(records))
    for name, code, kind, value in sorted(records, key=lambda r: (r[0].lower(), r[1])):
        if kind == b"blob":
            value = struct.pack(">I", len(value)) + value
        leaf += struct.pack(">I", len(name)) + name.encode("utf-16-be") + code + kind + value
    if len(leaf) > 4096:
        raise SystemExit("layout.py: too much for one block")
    # Block 0 is the list itself, 1 describes the tree, 2 holds the records. An address is the
    # offset plus the power of two that is the block's size.
    blocks = [2048 | 11, 32 | 5, 4096 | 12]
    root = struct.pack(">II", len(blocks), 0) + struct.pack(">256I", *blocks, *[0] * (256 - len(blocks)))
    root += struct.pack(">IB4sI", 1, 4, b"DSDB", 1)
    for power in range(32):
        free = power in range(6, 11) or power in range(13, 31)
        root += struct.pack(">II", 1, 1 << power) if free else struct.pack(">I", 0)
    head = struct.pack(">4sIII16s", b"Bud1", 2048, 2048, 2048, bytes.fromhex("0000100c000000870000200b00000000"))
    tree = struct.pack(">IIIII", 2, 0, len(records), 1, 4096)
    space = (head.ljust(32, b"\0") + tree).ljust(2048, b"\0") + root.ljust(2048, b"\0") + leaf.ljust(4096, b"\0")
    return struct.pack(">I", 1) + space


def main(volume, app):
    disk = plistlib.loads(subprocess.check_output(["diskutil", "info", "-plist", volume]))
    name, born = disk["VolumeName"], int(os.stat(volume).st_birthtime)
    picture = alias(volume, name, born)
    window = {
        "WindowBounds": "{{200, 140}, {%d, %d}}" % (WIDTH, HEIGHT + TITLE_BAR),
        "ShowSidebar": False, "ContainerShowSidebar": False, "ShowToolbar": False,
        "ShowStatusBar": False, "ShowPathbar": False, "ShowTabView": False, "SidebarWidth": 0,
    }
    view = {
        "viewOptionsVersion": 1, "arrangeBy": "none", "iconSize": float(ICON), "textSize": 13.0,
        "gridSpacing": 100.0, "gridOffsetX": 0.0, "gridOffsetY": 0.0, "labelOnBottom": True,
        "showIconPreview": False, "showItemInfo": False,
        "backgroundType": 2, "backgroundImageAlias": picture,
        "backgroundColorRed": 0.04, "backgroundColorGreen": 0.04, "backgroundColorBlue": 0.04,
    }

    def place(item, at):
        return (item, b"Iloc", b"blob", struct.pack(">IIII", at[0], at[1], 0xFFFFFFFF, 0xFFFF0000))

    records = [
        (".", b"bwsp", b"blob", plistlib.dumps(window, fmt=plistlib.FMT_BINARY)),
        (".", b"icvp", b"blob", plistlib.dumps(view, fmt=plistlib.FMT_BINARY)),
        (".", b"icvl", b"type", b"icnv"),
        (".", b"vSrn", b"long", struct.pack(">I", 1)),
        (".", b"pBBk", b"blob", bookmark(volume, name, born, disk.get("VolumeUUID", ""))),
        place(app, APP),
        place("Applications", FOLDER),
    ]
    # Only seen by people who show hidden files. Out of the way, below the picture.
    records += [place(item, (120 + 130 * i, HEIGHT + 200))
                for i, item in enumerate((".background", ".DS_Store", ".VolumeIcon.icns"))]
    with open(os.path.join(volume, ".DS_Store"), "wb") as out:
        out.write(store(records))


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    main(*sys.argv[1:])
