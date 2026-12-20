# One-shot migration image for the AWS staging deploy.
#
# Built FROM the `ci` target of backend/dockerfile (Abdelilah's file, not modified),
# which contains the Prisma CLI and the migrations. That target also keeps the npm
# bundled with the Node.js base image; its nested `tar` 7.5.22 carries 22 HIGH CVEs
# (Trivy, run 50660865522). The migration never needs npm, so npm/npx are removed and
# the Prisma CLI is started with node directly. The application runtime image does
# not ship npm either.
ARG BASE_IMAGE
FROM ${BASE_IMAGE}

USER root
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
           /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
    && test -f /app/node_modules/prisma/build/index.js

USER node
ENTRYPOINT ["node", "/app/node_modules/prisma/build/index.js"]
CMD ["migrate", "deploy"]
