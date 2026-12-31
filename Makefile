CC = gcc
CFLAGS = -Wall -Wextra -g -Iinclude
LIBS =

SRCS = src/main.c src/container.c src/contained.c src/contained_filter.c \
       src/cgroups.c src/fs.c \
       src/registry.c src/commit.c \
       src/network.c src/utils.c \
       src/logs.c src/stats.c \
       src/health.c src/volume.c \
       src/stack.c src/security.c \
       src/dns.c src/export.c \
       src/checkpoint.c

TARGET = mycontainer_linux

all: $(TARGET)

$(TARGET): $(SRCS) $(wildcard include/*.h)
	$(CC) $(CFLAGS) -o $(TARGET) $(SRCS) $(LIBS)

clean:
	rm -f $(TARGET)

clean-all: clean
	rm -rf registry/ containers/ network/ logs/ stats/ checkpoints/

# Engine state is relative to the working directory. Keep each fixture out of the dashboard.
define smoke_image
	set -eu; \
	engine="$(CURDIR)/$(TARGET)"; \
	work=$$(mktemp -d); \
	trap 'rm -rf -- "$$work"' EXIT; \
	cd "$$work"; \
	mkdir -p rootfs/bin rootfs/etc; \
	printf '%s\n' '#!/bin/sh' 'exit 0' > rootfs/bin/sh; \
	printf '%s\n' 'Smoke test rootfs' > rootfs/etc/motd; \
	chmod +x rootfs/bin/sh; \
	tar -czf rootfs.tar.gz -C rootfs .; \
	"$$engine" image push $(1) rootfs.tar.gz >/dev/null
endef

define smoke_container
	$(call smoke_image,smoke:test); \
	LINUXFORGE_SIMULATE=1 "$$engine" run --name=smoke-test --image=smoke:test --healthcheck='echo ok' --json /bin/sh > run.json; \
	id=$$(python3 -c 'import json; print(json.load(open("run.json"))["id"])'); \
	test -n "$$id"
endef

test-smoke-setup: $(TARGET)
	@$(smoke_container); echo "Smoke container: $$id"

test-logs: $(TARGET)
	@$(smoke_container); "$$engine" logs "$$id" --tail=10

test-stats: $(TARGET)
	@$(smoke_container); "$$engine" stats "$$id" --json

test-health: $(TARGET)
	@$(smoke_container); "$$engine" health "$$id" --run --json

test-stack: $(TARGET)
	@$(call smoke_image,alpine:3.18); \
	mkdir -p stacks; \
	cp "$(CURDIR)/stacks/test.json" stacks/test.json; \
	LINUXFORGE_SIMULATE=1 "$$engine" stack up stacks/test.json; \
	"$$engine" stack status test-stack; \
	"$$engine" stack down test-stack

test-dns: $(TARGET)
	./$(TARGET) dns ls

test-network: $(TARGET)
	bash ./test_network.sh

test-checkpoint: $(TARGET)
	@$(smoke_container); \
	"$$engine" checkpoint "$$id" checkpoints/test-smoke; \
	"$$engine" restore checkpoints/test-smoke restored-smoke

test-registry: $(TARGET)
	./$(TARGET) image ls --json

test-commit: $(TARGET)
	./$(TARGET) commit ls --json

test-json: $(TARGET)
	python3 ./test_json.py

.PHONY: test-startup
test-startup: $(TARGET)
	unshare --mount --pid --fork --mount-proc --net python3 -B test_startup.py

.PHONY: test-contained
test-contained: $(TARGET)
	python3 ./test_contained.py

test-all: test-json test-registry test-commit test-logs test-stats test-health test-stack test-dns test-network test-checkpoint

demo-run: $(TARGET)
	LINUXFORGE_SIMULATE=1 ./$(TARGET) run --name=demo-01 /bin/sh

demo-full: $(TARGET)
	mkdir -p /tmp/demo_rootfs/bin /tmp/demo_rootfs/etc
	echo '#!/bin/sh' > /tmp/demo_rootfs/bin/sh
	echo 'Hello from container!' > /tmp/demo_rootfs/etc/motd
	chmod +x /tmp/demo_rootfs/bin/sh
	tar -czf /tmp/demo_rootfs.tar.gz -C /tmp/demo_rootfs .
	./$(TARGET) image push alpine:3.18 /tmp/demo_rootfs.tar.gz
	LINUXFORGE_SIMULATE=1 ./$(TARGET) run --name=web-01 --image=alpine:3.18 /bin/sh
	./$(TARGET) image ls
	./$(TARGET) commit ls
	rm -rf /tmp/demo_rootfs /tmp/demo_rootfs.tar.gz

.PHONY: all clean clean-all test-smoke-setup test-logs test-stats test-health test-stack \
        test-dns test-network test-checkpoint test-registry test-commit test-json test-all \
        demo-run demo-full
