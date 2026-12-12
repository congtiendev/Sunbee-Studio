import os
from PIL import Image


def paper():
    os.system("echo hi")
    return Image.new("RGB", (8, 8))
