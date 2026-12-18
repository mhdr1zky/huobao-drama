import requests
from urllib3.exceptions import InsecureRequestWarning
import ssl

# Hilangkan peringatan SSL (untuk menghindari warning jika ada)
requests.packages.urllib3.disable_warnings(InsecureRequestWarning)

def check_comfyui_local():
    """Check connection to ComfyUI at http://127.0.0.1:8188"""
    url = "http://127.0.0.1:8188"
    try:
        response = requests.get(url, timeout=10)
        if response.status_code == 200:
            return f"✅ Connected successfully to Comfy-UI at {url}. Response status: {response.status_code}"
        else:
            return f"❌ Failed to connect. Status code: {response.status_code}."
    except requests.exceptions.RequestException as e:
        return f"❌ Request failed: {str(e)}"

def check_cloudflare_api():
    """Check connection and authentication with Cloudflare API"""
    url = "https://representing-zus-colored-postcards.trycloudflare.com"
    username = "rizky"
    password = "passwordku123"
    api_key = "sk-huobao-drama-2026"

    # Test simple GET request with Bearer token
    try:
        headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        }
        response = requests.get(url, headers=headers, timeout=10)
        
        if response.status_code == 200:
            return f"✅ Successfully accessed Cloudflare API. Status: {response.status_code}. Response body starts with: '{response.json().get('message', 'No message')}'"
        else:
            return f"❌ Failed to access Cloudflare API. Status code: {response.status_code}. Response: {response.text[:200]}"
    except requests.exceptions.RequestException as e:
        return f"❌ Request failed for Cloudflare API: {str(e)}"
    
    # If auth fails, check if the API key is valid
    try:
        # Try with basic auth (username/password)
        response = requests.get(url, 
                                auth=(username, password), 
                                headers={"Authorization": f"Bearer {api_key}"}, 
                                timeout=10)
        
        if response.status_code == 200:
            return "✅ Basic authentication successful: both username and API key work together."
        else:
            return f"❌ Authentication failed. Status code: {response.status_code}."
    except Exception as e:
        return f"❌ Authentication failed: {str(e)}"

# Run the checks
if __name__ == "__main__":
    print("🔍 Checking ComfyUI local endpoint (http://127.0.0.1:8188)...")
    print(check_comfyui_local())
    
    print("\n🔍 Checking Cloudflare API connection and authentication...")
    print(check_cloudflare_api())