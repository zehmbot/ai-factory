# Godot with only the export templates the factory uses, browser (to play-test) and Windows, and
# Blender to make the 3D models. Blender's Python also makes the sounds.
FROM debian:trixie-slim AS download
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl unzip
WORKDIR /download
ARG RELEASE=https://github.com/godotengine/godot/releases/download/4.8-stable
RUN curl -fsSLo editor.zip $RELEASE/Godot_v4.8-stable_linux.x86_64.zip \
 && echo "df6cc1aa1dab73ae61bfe9607a4cbcd8e9d8312f1c2792bc7234c2c3bb3b8893  editor.zip" | sha256sum -c \
 && unzip -q editor.zip && mv Godot_v4.8-stable_linux.x86_64 godot
RUN curl -fsSLo templates.zip $RELEASE/Godot_v4.8-stable_export_templates.tpz \
 && echo "b8469c093e25fab3b78c8e3e12474cd962550116ba363eac7bb83adc9c730c78  templates.zip" | sha256sum -c \
 && unzip -q templates.zip 'templates/version.txt' 'templates/web_nothreads_*' 'templates/windows_release_x86_64*'

FROM debian:trixie-slim AS blender
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl xz-utils
WORKDIR /download
RUN curl -fsSLo blender.tar.xz https://download.blender.org/release/Blender5.3/blender-5.3.1-linux-x64.tar.xz \
 && echo "32949925325bb85ee4273ea4c05841aa7abad81c5549c1543409f6824bc182fe  blender.tar.xz" | sha256sum -c \
 && mkdir blender && tar -xf blender.tar.xz -C blender --strip-components 1
# Graphics card code and translations are never used here.
RUN rm -rf blender/5.3/scripts/addons_core/cycles/lib blender/5.3/datafiles/locale

# Free fonts for the screens of games. Only plain Latin letters, normal and bold, with their licences.
FROM node:24-slim AS fonts
WORKDIR /download
RUN npm install --no-audit --no-fund --ignore-scripts \
  @fontsource/fredoka@6 @fontsource/pixelify-sans@6 @fontsource/press-start-2p@6 @fontsource/silkscreen@6 @fontsource/vt323@6 \
  @fontsource/jersey-10@6 @fontsource/cinzel@6 @fontsource/cinzel-decorative@6 @fontsource/medievalsharp@6 @fontsource/uncial-antiqua@6 \
  @fontsource/metamorphous@6 @fontsource/almendra@6 @fontsource/bangers@6 @fontsource/luckiest-guy@6 @fontsource/lilita-one@6 \
  @fontsource/chango@6 @fontsource/creepster@6 @fontsource/nosifer@6 @fontsource/orbitron@6 @fontsource/rajdhani@6 \
  @fontsource/audiowide@6 @fontsource/russo-one@6 @fontsource/nunito@6 @fontsource/baloo-2@6 @fontsource/alegreya@6 \
  @fontsource/amatic-sc@6 @fontsource/special-elite@6
RUN for font in node_modules/@fontsource/*; do name=$(basename "$font"); mkdir -p "/fonts/$name"; \
  cp "$font/LICENSE" "/fonts/$name/"; cp "$font"/files/"$name"-latin-[47]00-normal.woff2 "/fonts/$name/"; done

FROM node:24-slim
RUN apt-get update && apt-get install -y --no-install-recommends libfontconfig1 libegl1 libgl1 libice6 libsm6 \
  libx11-6 libxfixes3 libxi6 libxkbcommon0 libxrender1 libxxf86vm1 vorbis-tools mpg123 && rm -rf /var/lib/apt/lists/*
COPY --from=blender /download/blender /opt/blender
COPY --from=download /download/godot /usr/local/bin/godot
COPY --from=download /download/templates /opt/godot-templates
ENV HOME=/tmp
RUN mkdir -p /tmp/.local/share/godot/export_templates && ln -s /opt/godot-templates /tmp/.local/share/godot/export_templates/4.8.stable
# Only this one package, because Blender brings numpy.
RUN /opt/blender/5.3/python/bin/python3.13 -m ensurepip && /opt/blender/5.3/python/bin/python3.13 -m pip install \
  --no-cache-dir --no-deps --only-binary :all: --target /opt/sound-maker/lib scipy==1.18.1
COPY godot-game.mjs /usr/local/bin/godot-game
COPY starter /opt/godot-starter
COPY model-maker /opt/model-maker
COPY sound-maker /opt/sound-maker
COPY picture-maker /opt/picture-maker
COPY --from=fonts /fonts /opt/fonts
COPY screens /opt/godot-screens
RUN chmod +x /usr/local/bin/godot-game /opt/model-maker/make-model /opt/sound-maker/make-sounds /opt/picture-maker/make-pictures \
 && ln -s /opt/picture-maker/make-pictures /usr/local/bin/make-pictures \
 && ln -s /opt/sound-maker/make-sounds /usr/local/bin/make-sounds \
 && ln -s /opt/blender/blender /usr/local/bin/blender && ln -s /opt/model-maker/make-model /usr/local/bin/make-model
