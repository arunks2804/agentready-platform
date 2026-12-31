FROM golang:1.27.5-alpine AS build
WORKDIR /src
COPY go.mod ./
COPY . .
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/sandbox-controller ./cmd/sandbox-controller

# One static binary: the controller, the package proxy and the in-sandbox tools (copied into each sandbox).
FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /out/sandbox-controller /sandbox-controller
USER 65532:65532
ENTRYPOINT ["/sandbox-controller"]
