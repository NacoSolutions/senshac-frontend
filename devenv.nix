{ pkgs, ... }:

{
  imports = [ /workspace/common/main/devenv.nix ];

  packages = [ pkgs.cloudflared ];

  scripts.preview-tunnel.exec = ''
    exec cloudflared tunnel --url http://localhost:4321 "$@"
  '';
}
