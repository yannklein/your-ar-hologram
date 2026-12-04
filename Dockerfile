# syntax=docker/dockerfile:1
#
# Production image for Coolify (or any Docker host).
# Ruby 3.0.3 / Rails 6.1 / Webpacker 4. Webpacker 4 ships node-sass 4.14,
# which only builds on Node <= 14, hence the pinned Node version below.

ARG RUBY_VERSION=3.0.3
FROM ruby:${RUBY_VERSION}-slim-bullseye AS base

WORKDIR /rails

ENV RAILS_ENV=production \
    RACK_ENV=production \
    NODE_ENV=production \
    BUNDLE_DEPLOYMENT=1 \
    BUNDLE_PATH=/usr/local/bundle \
    BUNDLE_WITHOUT="development:test" \
    RAILS_SERVE_STATIC_FILES=true \
    RAILS_LOG_TO_STDOUT=true

# Debian 11 (bullseye) is end-of-life; its packages now live on archive.debian.org.
# (Ruby 3.0.3 images are not published for newer Debian releases.)
RUN printf '%s\n' \
      'deb http://archive.debian.org/debian bullseye main' \
      'deb http://archive.debian.org/debian bullseye-updates main' \
      'deb http://archive.debian.org/debian-security bullseye-security main' \
      > /etc/apt/sources.list && \
    rm -f /etc/apt/sources.list.d/*

# Runtime libraries:
#   libpq5                -> pg gem
#   libmagickwand         -> rmagick (QR marker generation)
#   libimage-exiftool-perl-> `exiftool` used for depth images
#   shared-mime-info      -> mimemagic gem (via carrierwave)
#   curl                  -> container healthcheck
RUN apt-get update -qq && \
    apt-get install --no-install-recommends -y \
      curl libpq5 libmagickwand-6.q16-6 libimage-exiftool-perl shared-mime-info \
      libxml2 libxslt1.1 && \
    rm -rf /var/lib/apt/lists/* /var/cache/apt/archives


# ---------- build stage: gems + assets ----------
FROM base AS build

RUN apt-get update -qq && \
    apt-get install --no-install-recommends -y \
      build-essential git pkg-config libpq-dev libmagickwand-dev \
      libxml2-dev libxslt1-dev python2 xz-utils && \
    rm -rf /var/lib/apt/lists/* /var/cache/apt/archives

ARG NODE_VERSION=14.21.3
ARG YARN_VERSION=1.22.19
RUN ARCH="$(dpkg --print-architecture | sed 's/amd64/x64/')" && \
    curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-${ARCH}.tar.xz" \
      | tar -xJ -C /usr/local --strip-components=1 && \
    npm install -g "yarn@${YARN_VERSION}" && \
    rm -rf /root/.npm

COPY Gemfile Gemfile.lock ./
RUN NOKOGIRI_USE_SYSTEM_LIBRARIES=1 bundle install && \
    rm -rf ~/.bundle "${BUNDLE_PATH}"/ruby/*/cache "${BUNDLE_PATH}"/ruby/*/bundler/gems/*/.git

COPY package.json yarn.lock ./
RUN yarn install --frozen-lockfile --network-timeout 600000

COPY . .

# Precompile Sprockets assets + Webpacker packs. A dummy secret is enough here;
# the real SECRET_KEY_BASE is injected at runtime.
RUN SECRET_KEY_BASE=precompile_dummy bundle exec rails assets:precompile && \
    rm -rf node_modules tmp/cache


# ---------- final image ----------
FROM base

COPY --from=build /usr/local/bundle /usr/local/bundle
COPY --from=build /rails /rails
# autoprefixer-rails / uglifier load ExecJS at boot, which needs a JS runtime.
COPY --from=build /usr/local/bin/node /usr/local/bin/node

RUN useradd rails --create-home --shell /bin/bash && \
    mkdir -p log tmp/pids storage && \
    chown -R rails:rails db log tmp storage public
USER rails:rails

ENTRYPOINT ["/rails/bin/docker-entrypoint"]

EXPOSE 3000
CMD ["bundle", "exec", "puma", "-C", "config/puma.rb"]
