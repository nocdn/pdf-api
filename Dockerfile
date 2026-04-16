# syntax=docker/dockerfile:1

FROM golang:1.24-alpine AS pdfcpu
RUN go install github.com/pdfcpu/pdfcpu/cmd/pdfcpu@latest

FROM oven/bun:1-alpine AS deps
WORKDIR /usr/src/app

COPY . ./
RUN if [ -f bun.lock ]; then bun install --frozen-lockfile --production; else bun install --production; fi

FROM oven/bun:1-alpine AS release
WORKDIR /usr/src/app

RUN apk add --no-cache zip

ENV NODE_ENV=production

COPY --from=pdfcpu /go/bin/pdfcpu /usr/local/bin/pdfcpu
COPY --from=deps /usr/src/app/node_modules ./node_modules
COPY . ./

USER bun
EXPOSE 1140

CMD ["bun", "run", "src/index.ts"]
