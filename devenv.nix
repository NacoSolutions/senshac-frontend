{ pkgs, ... }:

{
  imports = [ /workspace/common/main/devenv.nix ];
  packages = [ pkgs.cloudflared ];
}
