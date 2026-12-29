#!/bin/sh
mkdir -p docs
printf '# Current design\nA cron job on one VM polls MySQL every minute and sends reminder emails.\n' > docs/design.md
printf 'See docs/design.md for how reminders work.\n' > README.md
