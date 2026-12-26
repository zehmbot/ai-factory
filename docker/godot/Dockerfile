# Godot with only the export templates the factory uses: browser (to play-test) and Windows.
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

FROM node:24-slim
RUN apt-get update && apt-get install -y --no-install-recommends libfontconfig1 && rm -rf /var/lib/apt/lists/*
COPY --from=download /download/godot /usr/local/bin/godot
COPY --from=download /download/templates /opt/godot-templates
ENV HOME=/tmp
RUN mkdir -p /tmp/.local/share/godot/export_templates && ln -s /opt/godot-templates /tmp/.local/share/godot/export_templates/4.8.stable
COPY godot-game.mjs /usr/local/bin/godot-game
COPY starter /opt/godot-starter
RUN chmod +x /usr/local/bin/godot-game
