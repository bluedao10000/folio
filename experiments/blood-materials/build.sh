#!/bin/sh
set -eu
cd "$(dirname "$0")"
(cd native && blood build material.rows --emit cdylib -o ../libmaterial.dylib)
install_name_tool -id @loader_path/libmaterial.dylib libmaterial.dylib
codesign -s - -f libmaterial.dylib
clang -O3 -bundle -undefined dynamic_lookup -I"$(dirname "$(command -v node)")/../include/node" bridge.c ./libmaterial.dylib -o rows.node
