# QR code poster shown on the wall of the emulator's virtual camera scene (ui-ppc#134 proof).
import sys
import qrcode

img = qrcode.make('PROOF134CAMERA', box_size=20, border=4)
img.save(sys.argv[1])
