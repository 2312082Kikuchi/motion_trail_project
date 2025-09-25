import asyncio
import websockets
import cv2
from ultralytics import YOLO
import json
import base64

# YOLOv8n (nano) モデルをロード
model = YOLO('yolov8n.pt')

# Webカメラを起動
cap = cv2.VideoCapture(1)

if not cap.isOpened():
    print("エラー: Webカメラを開けませんでした。")
    print("カメラが接続されているか、他のアプリで使用されていないか確認してください。")
    print("カメラのインデックスを 0, 1, 2 などに変更して再試行してください。")
    exit()

# Webカメラの解像度を取得
cam_width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
cam_height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
print(f"Webカメラの解像度: {cam_width}x{cam_height}")

# 背景画像としてWebブラウザに送る解像度 (負荷軽減のため元の解像度より小さくする)
STREAM_WIDTH = 640
STREAM_HEIGHT = int(cam_height * (STREAM_WIDTH / cam_width))

print("WebSocketサーバーを起動中...")

# WebSocketサーバーのハンドラー関数
async def detection_handler(websocket):
    try:
        while True:
            ret, frame = cap.read()
            if not ret:
                print("フレームの読み込みに失敗しました。ストリームを終了します。")
                break

            # YOLOモデルを使って人物を検出・追跡 (classes=[0]は「人」だけを検出する設定)
            results = model.track(frame, persist=True, classes=[0], tracker="bytetrack.yaml")

            person_data = []
            if results and results[0].boxes and results[0].boxes.id is not None:
                for i, box in enumerate(results[0].boxes.xywhn):
                    person_id = int(results[0].boxes.id[i])
                    x_center_px = float(box[0]) * cam_width
                    y_center_px = float(box[1]) * cam_height
                    
                    person_data.append({
                        "id": person_id,
                        "x": x_center_px,
                        "y": y_center_px
                    })
            
            # 背景映像の準備
            resized_frame = cv2.resize(frame, (STREAM_WIDTH, STREAM_HEIGHT))
            _, buffer = cv2.imencode('.jpg', resized_frame, [cv2.IMWRITE_JPEG_QUALITY, 80])
            image_base64 = base64.b64encode(buffer).decode('utf-8')

            # 全てのデータをまとめてWebSocketで送信
            payload = {
                "persons": person_data,
                "image": image_base64,
                "cam_original_width": cam_width,
                "cam_original_height": cam_height
            }
            await websocket.send(json.dumps(payload))

            await asyncio.sleep(0.01)

    except websockets.exceptions.ConnectionClosedOK:
        print("クライアントとの接続が正常に閉じられました。")
    except Exception as e:
        print(f"エラーが発生しました: {e}")
    finally:
        pass # このコードにはcv2.imshowのウィンドウを閉じる処理は元々ありませんでした

async def main():
    server = await websockets.serve(detection_handler, "localhost", 8765)
    print(f"サーバーは ws://localhost:8765 でリッスンしています...")
    await server.wait_closed()

if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("\nサーバーを停止します。")
    finally:
        cap.release()
        cv2.destroyAllWindows()