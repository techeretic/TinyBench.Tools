# Test assets

- `group-photo.jpg`: "Astronaut Candidate Group Photo - ASCAN Class of 2025" (NASA/JSC, jsc2025e075905),
  a work of the U.S. federal government in the public domain. Source:
  https://commons.wikimedia.org/wiki/File:Astronaut_Candidate_Group_Photo_-_ASCAN_Class_of_2025_-_September_17,_2025_(jsc2025e075905_alt).jpg
  Resized to 2400 px wide, metadata removed, and stored turned a quarter turn counter-clockwise:
  the test fixture adds EXIF orientation 6, so it displays upright (and orientation is tested too).
  Ten people, all faces visible: used by the Blur Faces tests.
- `portrait.jpg`: "Jessica Watkins official portrait" (NASA), a work of the U.S. federal government in the
  public domain. Source: https://commons.wikimedia.org/wiki/File:Jessica_Watkins_official_portrait.jpg
  Resized to 1200 × 1500, metadata removed. One front-facing person on a busy background: used by the
  ID Photo Maker tests.
- `phone-rotated.heic`: a 400 × 300 two-colour test picture (red left, blue right) saved as HEIC
  with orientation 6 (turn 90° clockwise) and made-up EXIF (TestMaker Phone 12, a GPS position).
  Drawn for these tests (TOOL-129).
- `photo-denoise-double/`: a 656-byte stand-in for the Photo Noise Remover's model (#12), made by
  `make.py` (PyTorch): the same input and output names and shape as the real model, but a 5 × 5 box
  blur with zero padding, so its tile edges come out dark and the tiling test can catch seams.
