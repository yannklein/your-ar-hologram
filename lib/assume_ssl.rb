# Backport of Rails 7.1's `config.assume_ssl`.
#
# In production the app sits behind a proxy (Coolify) that terminates TLS and
# forwards plain HTTP. Without this, Rails sees every request as http://, so the
# CSRF origin check rejects form posts whose Origin is https:// (422
# InvalidAuthenticityToken) and generated URLs use http://.
class AssumeSSL
  def initialize(app)
    @app = app
  end

  def call(env)
    env["HTTPS"] = "on"
    env["HTTP_X_FORWARDED_PORT"] = "443"
    env["HTTP_X_FORWARDED_PROTO"] = "https"
    env["rack.url_scheme"] = "https"
    @app.call(env)
  end
end
