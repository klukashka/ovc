FROM debian:bookworm-slim@sha256:e67eeead736ff7bbe258ef088bff683635c561b1fcfefad0806c1df4ab49ce0e
RUN apt-get update && apt-get install -y --no-install-recommends libreoffice-impress poppler-utils python3 fonts-liberation && rm -rf /var/lib/apt/lists/*
COPY render.py /opt/render.py
ENV HOME=/tmp LANG=C.UTF-8
USER 65534:65534
WORKDIR /tmp
ENTRYPOINT ["/usr/bin/timeout", "--kill-after=3", "72", "/usr/bin/python3", "-I", "/opt/render.py"]
